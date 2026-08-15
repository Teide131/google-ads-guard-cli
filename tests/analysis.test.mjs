import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { analyzeSearchTerms, analyzeTracking, healthScore, recommendBudgets } from "../dist/analysis/engine.js";

const policy = {
  maxRows: 100,
  timeoutMs: 30000,
  maxRetries: 1,
  minimumClicks: 20,
  minimumConversions: 5,
  wasteCostMicros: 50000000,
  targetRoas: 3,
  maximumBudgetChangePercent: 10,
};

test("tracking evidence confirms an enabled primary action", async () => {
  const rows = JSON.parse(await readFile("tests/fixtures/tracking.json", "utf8"));
  const result = analyzeTracking(rows);
  assert.equal(result.findings[0].id, "tracking.enabled-primary-present");
  assert.equal(result.recommendations.length, 0);
});

test("negative candidates require both click and cost thresholds and remain proposals", async () => {
  const rows = JSON.parse(await readFile("tests/fixtures/search-terms.json", "utf8"));
  const result = analyzeSearchTerms(rows, policy);
  assert.equal(result.recommendations.length, 1);
  assert.equal(result.recommendations[0].requiresApproval, true);
  assert.equal(result.recommendations[0].missingFacts.length, 3);
});

test("budget recommendation requires configured targets and sufficient evidence", () => {
  const rows = [{ campaign: { id: "1", name: "Synthetic" }, campaignBudget: { amountMicros: "100000000" }, metrics: { clicks: "100", conversions: 10, costMicros: "100000000", conversionsValue: 400, searchBudgetLostImpressionShare: 0.25 } }];
  const result = recommendBudgets(rows, policy);
  assert.equal(result.recommendations[0].direction, "increase");
  assert.deepEqual(healthScore([{ ...result.findings[0], severity: "critical" }]), { score: 60, grade: "at-risk" });
});
