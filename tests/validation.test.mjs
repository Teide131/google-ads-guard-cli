import assert from "node:assert/strict";
import test from "node:test";
import { ensureReadOnlyGaql, normalizeCustomerId, validateDateRange } from "../dist/validation.js";
import { redactSensitive } from "../dist/redact.js";

test("normalizes only exact ten-digit customer IDs", () => {
  assert.equal(normalizeCustomerId("123-456-7890"), "1234567890");
  assert.throws(() => normalizeCustomerId("123"), /exactly 10 digits/u);
});

test("adds a bounded limit to a single SELECT", () => {
  assert.equal(ensureReadOnlyGaql("SELECT campaign.id FROM campaign", 100), "SELECT campaign.id FROM campaign LIMIT 100");
});

test("rejects mutation-like, commented, multi-query, and oversized limits", () => {
  for (const query of [
    "SELECT campaign.id FROM campaign; SELECT customer.id FROM customer",
    "SELECT campaign.id FROM campaign -- comment",
    "UPDATE campaign SET name = 'x'",
    "SELECT campaign.id FROM campaign LIMIT 101",
  ]) assert.throws(() => ensureReadOnlyGaql(query, 100));
});

test("validates date order, calendar dates, and maximum range", () => {
  assert.deepEqual(validateDateRange("2026-01-01", "2026-01-31"), { start: "2026-01-01", end: "2026-01-31" });
  assert.throws(() => validateDateRange("2026-02-30", "2026-03-01"));
  assert.throws(() => validateDateRange("2026-02-01", "2026-01-01"));
  assert.throws(() => validateDateRange("2024-01-01", "2026-01-01"));
});

test("redacts bearer tokens and explicit secret values", () => {
  const secret = "synthetic-secret-value";
  const redacted = redactSensitive(`Bearer token.value developer-token: ${secret}`, [secret]);
  assert.equal(redacted.includes(secret), false);
  assert.equal(redacted.includes("token.value"), false);
});
