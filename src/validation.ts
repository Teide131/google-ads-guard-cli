import { GuardError } from "./errors.js";

const CUSTOMER_ID = /^\d{10}$/u;
const ENTITY_ID = /^\d{1,20}$/u;
const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/u;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;
const PROFILE_NAME = /^[a-z0-9][a-z0-9-]{1,62}$/u;

export const ALLOWED_API_VERSIONS = ["v23", "v24", "v25"] as const;
export type ApiVersion = (typeof ALLOWED_API_VERSIONS)[number];

export const ALLOWED_SEGMENTS = [
  "device",
  "ad_network_type",
  "day_of_week",
  "hour_of_day",
] as const;

export function normalizeCustomerId(value: string): string {
  const normalized = value.replace(/^customers\//u, "").replace(/-/gu, "");
  if (!CUSTOMER_ID.test(normalized)) {
    throw new GuardError("INVALID_INPUT", "Customer ID must contain exactly 10 digits.");
  }
  return normalized;
}

export function validateEntityId(value: string, label = "Entity ID"): string {
  if (!ENTITY_ID.test(value)) {
    throw new GuardError("INVALID_INPUT", `${label} must contain 1 to 20 digits.`);
  }
  return value;
}

export function validateEnvironmentName(value: string, label: string): string {
  if (!ENV_NAME.test(value)) {
    throw new GuardError("INVALID_PROFILE", `${label} must be an uppercase environment-variable name.`);
  }
  return value;
}

export function validateProfileName(value: string): string {
  if (!PROFILE_NAME.test(value)) {
    throw new GuardError("INVALID_PROFILE", "Profile name must use 2-63 lowercase letters, digits, or hyphens.");
  }
  return value;
}

export function validateDate(value: string, label: string): string {
  if (!ISO_DATE.test(value)) {
    throw new GuardError("INVALID_INPUT", `${label} must use YYYY-MM-DD.`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new GuardError("INVALID_INPUT", `${label} is not a valid calendar date.`);
  }
  return value;
}

export function validateDateRange(start: string, end: string): { start: string; end: string } {
  validateDate(start, "Start date");
  validateDate(end, "End date");
  const startMs = Date.parse(`${start}T00:00:00Z`);
  const endMs = Date.parse(`${end}T00:00:00Z`);
  if (startMs > endMs) throw new GuardError("INVALID_INPUT", "Start date must not be after end date.");
  if ((endMs - startMs) / 86_400_000 > 366) {
    throw new GuardError("INVALID_INPUT", "A single report date range cannot exceed 367 days.");
  }
  return { start, end };
}

export function validateLimit(value: unknown, maximum = 5000): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(number) || number < 1 || number > maximum) {
    throw new GuardError("INVALID_INPUT", `Limit must be an integer from 1 to ${maximum}.`);
  }
  return number;
}

export function validateApiVersion(value: unknown): ApiVersion {
  if (typeof value !== "string" || !ALLOWED_API_VERSIONS.includes(value as ApiVersion)) {
    throw new GuardError("INVALID_PROFILE", `API version must be one of ${ALLOWED_API_VERSIONS.join(", ")}.`);
  }
  return value as ApiVersion;
}

export function validateEnum<T extends string>(value: string, allowed: readonly T[], label: string): T {
  if (!allowed.includes(value as T)) {
    throw new GuardError("INVALID_INPUT", `${label} must be one of ${allowed.join(", ")}.`);
  }
  return value as T;
}

export function validateSegment(value: string): (typeof ALLOWED_SEGMENTS)[number] {
  return validateEnum(value, ALLOWED_SEGMENTS, "Segment");
}

export function ensureReadOnlyGaql(query: string, maxRows: number): string {
  if (query.length === 0 || query.length > 20_000) {
    throw new GuardError("QUERY_REJECTED", "GAQL must contain 1 to 20,000 characters.");
  }
  if (/;|--|\/\*/u.test(query)) {
    throw new GuardError("QUERY_REJECTED", "GAQL comments and statement separators are not allowed.");
  }
  const trimmed = query.trim();
  if (!/^SELECT\s/iu.test(trimmed) || !/\sFROM\s/iu.test(trimmed)) {
    throw new GuardError("QUERY_REJECTED", "Only a single GAQL SELECT query is allowed.");
  }
  if (/\b(MUTATE|CREATE|UPDATE|DELETE|INSERT|REMOVE)\b/iu.test(trimmed)) {
    throw new GuardError("QUERY_REJECTED", "Mutation-like keywords are not allowed.");
  }
  const selectCount = (trimmed.match(/\bSELECT\b/giu) ?? []).length;
  const fromCount = (trimmed.match(/\bFROM\b/giu) ?? []).length;
  if (selectCount !== 1 || fromCount !== 1) {
    throw new GuardError("QUERY_REJECTED", "Exactly one SELECT and one FROM clause are required.");
  }
  const limitMatch = trimmed.match(/\bLIMIT\s+(\d+)\s*(?:PARAMETERS\b[\s\S]*)?$/iu);
  if (limitMatch?.[1]) {
    validateLimit(limitMatch[1], maxRows);
    return trimmed;
  }
  if (/\bLIMIT\b/iu.test(trimmed)) {
    throw new GuardError("QUERY_REJECTED", "LIMIT must be a bounded integer at the end of the query.");
  }
  if (/\bPARAMETERS\b/iu.test(trimmed)) {
    throw new GuardError("QUERY_REJECTED", "Raw PARAMETERS require an explicit bounded LIMIT before PARAMETERS.");
  }
  return `${trimmed} LIMIT ${maxRows}`;
}

export function assertPlainObject(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new GuardError("INVALID_PROFILE", `${label} must be an object.`);
  }
}

export function assertExactKeys(value: Record<string, unknown>, allowed: readonly string[], label: string): void {
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new GuardError("INVALID_PROFILE", `${label} contains unsupported keys: ${unknown.join(", ")}.`);
  }
}
