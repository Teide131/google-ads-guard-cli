import { readFile } from "node:fs/promises";
import path from "node:path";
import { GuardError } from "../errors.js";
import {
  assertExactKeys,
  assertPlainObject,
  normalizeCustomerId,
  validateApiVersion,
  validateEnvironmentName,
  validateLimit,
  validateProfileName,
  type ApiVersion,
} from "../validation.js";

export interface ExpectedCustomer {
  id: string;
  name: string;
  currencyCode: string;
  timeZone: string;
}

export type AuthProfile =
  | {
      type: "environment";
      developerTokenEnv: string;
      accessTokenEnv: string;
      expectedPrincipal?: string;
    }
  | {
      type: "gcloud";
      developerTokenEnv: string;
      expectedPrincipal: string;
    };

export interface RecommendationPolicy {
  maxRows: number;
  timeoutMs: number;
  maxRetries: number;
  minimumClicks: number;
  minimumConversions: number;
  wasteCostMicros: number;
  targetRoas?: number;
  targetCpaMicros?: number;
  maximumBudgetChangePercent: number;
}

export interface GuardProfile {
  profileVersion: 1;
  name: string;
  apiVersion: ApiVersion;
  auth: AuthProfile;
  managerCustomerId?: string;
  allowedCustomers: ExpectedCustomer[];
  policy: RecommendationPolicy;
}

const DEFAULT_POLICY: RecommendationPolicy = {
  maxRows: 1000,
  timeoutMs: 30_000,
  maxRetries: 2,
  minimumClicks: 20,
  minimumConversions: 5,
  wasteCostMicros: 50_000_000,
  maximumBudgetChangePercent: 10,
};

function requiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new GuardError("INVALID_PROFILE", `${label} must be a non-empty string.`);
  }
  return value.trim();
}

function optionalPositiveNumber(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new GuardError("INVALID_PROFILE", `${label} must be a positive number.`);
  }
  return value;
}

function parseAuth(value: unknown): AuthProfile {
  assertPlainObject(value, "auth");
  const type = requiredString(value.type, "auth.type");
  if (type === "environment") {
    assertExactKeys(value, ["type", "developerTokenEnv", "accessTokenEnv", "expectedPrincipal"], "auth");
    const expectedPrincipal = value.expectedPrincipal === undefined
      ? undefined
      : requiredString(value.expectedPrincipal, "auth.expectedPrincipal");
    return {
      type,
      developerTokenEnv: validateEnvironmentName(requiredString(value.developerTokenEnv, "auth.developerTokenEnv"), "auth.developerTokenEnv"),
      accessTokenEnv: validateEnvironmentName(requiredString(value.accessTokenEnv, "auth.accessTokenEnv"), "auth.accessTokenEnv"),
      ...(expectedPrincipal === undefined ? {} : { expectedPrincipal }),
    };
  }
  if (type === "gcloud") {
    assertExactKeys(value, ["type", "developerTokenEnv", "expectedPrincipal"], "auth");
    return {
      type,
      developerTokenEnv: validateEnvironmentName(requiredString(value.developerTokenEnv, "auth.developerTokenEnv"), "auth.developerTokenEnv"),
      expectedPrincipal: requiredString(value.expectedPrincipal, "auth.expectedPrincipal"),
    };
  }
  throw new GuardError("INVALID_PROFILE", "auth.type must be environment or gcloud.");
}

function parseCustomer(value: unknown, index: number): ExpectedCustomer {
  assertPlainObject(value, `allowedCustomers[${index}]`);
  assertExactKeys(value, ["id", "name", "currencyCode", "timeZone"], `allowedCustomers[${index}]`);
  const currencyCode = requiredString(value.currencyCode, `allowedCustomers[${index}].currencyCode`).toUpperCase();
  if (!/^[A-Z]{3}$/u.test(currencyCode)) {
    throw new GuardError("INVALID_PROFILE", `allowedCustomers[${index}].currencyCode must be a three-letter code.`);
  }
  return {
    id: normalizeCustomerId(requiredString(value.id, `allowedCustomers[${index}].id`)),
    name: requiredString(value.name, `allowedCustomers[${index}].name`),
    currencyCode,
    timeZone: requiredString(value.timeZone, `allowedCustomers[${index}].timeZone`),
  };
}

function parsePolicy(value: unknown): RecommendationPolicy {
  if (value === undefined) return { ...DEFAULT_POLICY };
  assertPlainObject(value, "policy");
  assertExactKeys(value, [
    "maxRows",
    "timeoutMs",
    "maxRetries",
    "minimumClicks",
    "minimumConversions",
    "wasteCostMicros",
    "targetRoas",
    "targetCpaMicros",
    "maximumBudgetChangePercent",
  ], "policy");
  const policy = { ...DEFAULT_POLICY };
  if (value.maxRows !== undefined) policy.maxRows = validateLimit(value.maxRows, 5000);
  for (const [key, minimum, maximum] of [
    ["timeoutMs", 1_000, 120_000],
    ["maxRetries", 0, 5],
    ["minimumClicks", 1, 100_000],
    ["minimumConversions", 1, 100_000],
    ["wasteCostMicros", 1, Number.MAX_SAFE_INTEGER],
    ["maximumBudgetChangePercent", 1, 25],
  ] as const) {
    const raw = value[key];
    if (raw === undefined) continue;
    if (typeof raw !== "number" || !Number.isInteger(raw) || raw < minimum || raw > maximum) {
      throw new GuardError("INVALID_PROFILE", `policy.${key} must be an integer from ${minimum} to ${maximum}.`);
    }
    policy[key] = raw;
  }
  const targetRoas = optionalPositiveNumber(value.targetRoas, "policy.targetRoas");
  const targetCpaMicros = optionalPositiveNumber(value.targetCpaMicros, "policy.targetCpaMicros");
  if (targetRoas !== undefined) policy.targetRoas = targetRoas;
  if (targetCpaMicros !== undefined) policy.targetCpaMicros = targetCpaMicros;
  return policy;
}

export function parseProfile(value: unknown): GuardProfile {
  assertPlainObject(value, "profile");
  assertExactKeys(value, ["profileVersion", "name", "apiVersion", "auth", "managerCustomerId", "allowedCustomers", "policy"], "profile");
  if (value.profileVersion !== 1) throw new GuardError("INVALID_PROFILE", "profileVersion must be 1.");
  if (!Array.isArray(value.allowedCustomers) || value.allowedCustomers.length === 0) {
    throw new GuardError("INVALID_PROFILE", "allowedCustomers must contain at least one exact customer identity.");
  }
  const allowedCustomers = value.allowedCustomers.map(parseCustomer);
  if (new Set(allowedCustomers.map((customer) => customer.id)).size !== allowedCustomers.length) {
    throw new GuardError("INVALID_PROFILE", "allowedCustomers contains duplicate customer IDs.");
  }
  const managerCustomerId = value.managerCustomerId === undefined
    ? undefined
    : normalizeCustomerId(requiredString(value.managerCustomerId, "managerCustomerId"));
  return {
    profileVersion: 1,
    name: validateProfileName(requiredString(value.name, "name")),
    apiVersion: validateApiVersion(value.apiVersion),
    auth: parseAuth(value.auth),
    ...(managerCustomerId === undefined ? {} : { managerCustomerId }),
    allowedCustomers,
    policy: parsePolicy(value.policy),
  };
}

export async function loadProfile(profilePath: string): Promise<GuardProfile> {
  if (!path.isAbsolute(profilePath)) {
    throw new GuardError("INVALID_PROFILE", "Profile path must be absolute.");
  }
  let text: string;
  try {
    text = await readFile(profilePath, "utf8");
  } catch (error) {
    throw new GuardError("INVALID_PROFILE", `Cannot read profile: ${(error as Error).message}`);
  }
  try {
    return parseProfile(JSON.parse(text));
  } catch (error) {
    if (error instanceof GuardError) throw error;
    throw new GuardError("INVALID_PROFILE", `Profile is not valid JSON: ${(error as Error).message}`);
  }
}

export function expectedCustomer(profile: GuardProfile, customerId: string): ExpectedCustomer {
  const id = normalizeCustomerId(customerId);
  const customer = profile.allowedCustomers.find((item) => item.id === id);
  if (!customer) {
    throw new GuardError("CUSTOMER_NOT_ALLOWED", `Customer ${id} is not in profile ${profile.name}.`);
  }
  return customer;
}
