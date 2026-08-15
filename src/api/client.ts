import { createHash } from "node:crypto";
import type { GuardProfile, ExpectedCustomer } from "../config/profile.js";
import type { AuthMaterial } from "../auth/provider.js";
import { GuardError } from "../errors.js";
import { expectedCustomer } from "../config/profile.js";
import { ensureReadOnlyGaql, normalizeCustomerId } from "../validation.js";
import { identityQuery } from "../gaql/recipes.js";

export interface AccountIdentity {
  id: string;
  name: string;
  currencyCode: string;
  timeZone: string;
  manager: boolean;
  testAccount: boolean;
  status: string;
}

export interface QueryResult {
  rows: unknown[];
  requestIds: string[];
  queryDigest: string;
  attempts: number;
}

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface ClientOptions {
  fetch?: FetchLike;
  sleep?: (milliseconds: number) => Promise<void>;
  random?: () => number;
}

function queryDigest(query: string): string {
  return createHash("sha256").update(query).digest("hex");
}

function numericString(value: unknown): string {
  return typeof value === "number" || typeof value === "string" ? String(value) : "";
}

function parseIdentity(row: unknown): AccountIdentity {
  const customer = typeof row === "object" && row !== null
    ? (row as Record<string, unknown>).customer
    : undefined;
  if (typeof customer !== "object" || customer === null) {
    throw new GuardError("ACCOUNT_IDENTITY_MISMATCH", "Identity query did not return a customer object.");
  }
  const object = customer as Record<string, unknown>;
  return {
    id: normalizeCustomerId(numericString(object.id)),
    name: typeof object.descriptiveName === "string" ? object.descriptiveName : "",
    currencyCode: typeof object.currencyCode === "string" ? object.currencyCode : "",
    timeZone: typeof object.timeZone === "string" ? object.timeZone : "",
    manager: object.manager === true,
    testAccount: object.testAccount === true,
    status: typeof object.status === "string" ? object.status : "UNKNOWN",
  };
}

function assertIdentity(actual: AccountIdentity, expected: ExpectedCustomer): void {
  const mismatches: Record<string, { expected: unknown; actual: unknown }> = {};
  for (const [field, expectedValue, actualValue] of [
    ["id", expected.id, actual.id],
    ["name", expected.name, actual.name],
    ["currencyCode", expected.currencyCode, actual.currencyCode],
    ["timeZone", expected.timeZone, actual.timeZone],
  ] as const) {
    if (expectedValue !== actualValue) mismatches[field] = { expected: expectedValue, actual: actualValue };
  }
  if (Object.keys(mismatches).length > 0) {
    throw new GuardError("ACCOUNT_IDENTITY_MISMATCH", "Google Ads account identity does not match the profile.", {
      details: { mismatches },
    });
  }
}

function retryableResponse(status: number, errorStatus: string, retryAfter: string | null): boolean {
  if ([500, 502, 503, 504].includes(status)) return true;
  if (["UNAVAILABLE", "DEADLINE_EXCEEDED", "INTERNAL", "UNKNOWN", "ABORTED"].includes(errorStatus)) return true;
  return status === 429 && retryAfter !== null;
}

function retryDelay(attempt: number, retryAfter: string | null, random: () => number): number {
  if (retryAfter && /^\d+$/u.test(retryAfter)) return Math.min(Number(retryAfter) * 1000, 10_000);
  return Math.min(1000 * 2 ** attempt + Math.floor(random() * 250), 10_000);
}

export class GoogleAdsClient {
  readonly profile: GuardProfile;
  readonly auth: AuthMaterial;
  readonly fetchFn: FetchLike;
  readonly sleep: (milliseconds: number) => Promise<void>;
  readonly random: () => number;
  #identityCache = new Map<string, { identity: AccountIdentity; requestIds: string[] }>();

  constructor(profile: GuardProfile, auth: AuthMaterial, options: ClientOptions = {}) {
    this.profile = profile;
    this.auth = auth;
    this.fetchFn = options.fetch ?? fetch;
    this.sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
    this.random = options.random ?? Math.random;
  }

  async verifyIdentity(customerId: string): Promise<{ identity: AccountIdentity; requestIds: string[] }> {
    const id = normalizeCustomerId(customerId);
    const cached = this.#identityCache.get(id);
    if (cached) return cached;
    const expected = expectedCustomer(this.profile, id);
    const result = await this.#request(id, identityQuery());
    if (result.rows.length !== 1) {
      throw new GuardError("ACCOUNT_IDENTITY_MISMATCH", "Identity query must return exactly one row.", {
        details: { rowCount: result.rows.length },
      });
    }
    const identity = parseIdentity(result.rows[0]);
    assertIdentity(identity, expected);
    const verified = { identity, requestIds: result.requestIds };
    this.#identityCache.set(id, verified);
    return verified;
  }

  async query(customerId: string, gaql: string): Promise<QueryResult & { identity: AccountIdentity }> {
    const id = normalizeCustomerId(customerId);
    expectedCustomer(this.profile, id);
    const bounded = ensureReadOnlyGaql(gaql, this.profile.policy.maxRows);
    const verified = await this.verifyIdentity(id);
    const result = await this.#request(id, bounded);
    return {
      ...result,
      requestIds: [...new Set([...verified.requestIds, ...result.requestIds])],
      identity: verified.identity,
    };
  }

  async #request(customerId: string, gaql: string): Promise<QueryResult> {
    const url = `https://googleads.googleapis.com/${this.profile.apiVersion}/customers/${customerId}/googleAds:searchStream`;
    let lastError: GuardError | undefined;
    for (let attempt = 0; attempt <= this.profile.policy.maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.profile.policy.timeoutMs);
      try {
        const headers: Record<string, string> = {
          Authorization: `Bearer ${this.auth.accessToken}`,
          "developer-token": this.auth.developerToken,
          "Content-Type": "application/json",
        };
        if (this.profile.managerCustomerId) headers["login-customer-id"] = this.profile.managerCustomerId;
        const response = await this.fetchFn(url, {
          method: "POST",
          headers,
          body: JSON.stringify({ query: gaql }),
          signal: controller.signal,
        });
        const text = await response.text();
        let data: unknown;
        try {
          data = JSON.parse(text);
        } catch {
          data = { rawResponse: text.slice(0, 2000) };
        }
        if (!response.ok) {
          const errorObject = typeof data === "object" && data !== null
            ? (data as Record<string, unknown>).error
            : undefined;
          const typedError = typeof errorObject === "object" && errorObject !== null
            ? errorObject as Record<string, unknown>
            : {};
          const errorStatus = typeof typedError.status === "string" ? typedError.status : "";
          const message = typeof typedError.message === "string" ? typedError.message : `Google Ads API HTTP ${response.status}`;
          const retryable = retryableResponse(response.status, errorStatus, response.headers.get("retry-after"));
          lastError = new GuardError("API_ERROR", message, {
            retryable,
            details: {
              httpStatus: response.status,
              status: errorStatus || "UNKNOWN",
              requestId: response.headers.get("request-id") ?? "unavailable",
              errors: Array.isArray(typedError.details) ? typedError.details : [],
            },
          });
          if (retryable && attempt < this.profile.policy.maxRetries) {
            await this.sleep(retryDelay(attempt, response.headers.get("retry-after"), this.random));
            continue;
          }
          throw lastError;
        }
        if (!Array.isArray(data)) {
          throw new GuardError("API_ERROR", "SearchStream response must be a JSON array.");
        }
        const rows: unknown[] = [];
        const requestIds = new Set<string>();
        const headerRequestId = response.headers.get("request-id");
        if (headerRequestId) requestIds.add(headerRequestId);
        for (const batch of data) {
          if (typeof batch !== "object" || batch === null) continue;
          const object = batch as Record<string, unknown>;
          if (typeof object.requestId === "string") requestIds.add(object.requestId);
          if (Array.isArray(object.results)) rows.push(...object.results);
        }
        return {
          rows,
          requestIds: [...requestIds],
          queryDigest: queryDigest(gaql),
          attempts: attempt + 1,
        };
      } catch (error) {
        if (error instanceof GuardError) throw error;
        const aborted = error instanceof Error && error.name === "AbortError";
        lastError = new GuardError(aborted ? "API_TIMEOUT" : "API_ERROR", aborted
          ? `Google Ads request exceeded ${this.profile.policy.timeoutMs} ms.`
          : `Google Ads request failed: ${(error as Error).message}`, { retryable: true });
        if (attempt < this.profile.policy.maxRetries) {
          await this.sleep(retryDelay(attempt, null, this.random));
          continue;
        }
        throw lastError;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError ?? new GuardError("API_ERROR", "Google Ads request failed without a captured error.");
  }
}
