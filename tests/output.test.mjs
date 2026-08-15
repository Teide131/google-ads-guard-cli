import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { serializeEnvelope, writeOutput } from "../dist/output/serialize.js";

const envelope = {
  schemaVersion: "1.0",
  generatedAt: "2026-08-16T00:00:00.000Z",
  command: "query",
  readOnly: true,
  source: { profile: "synthetic", apiVersion: "v25", authProvider: "environment", principal: "test", principalVerification: "declared", customer: { id: "1234567890", name: "Synthetic", currencyCode: "USD", timeZone: "Etc/UTC", manager: false, testAccount: true, status: "ENABLED" }, requestIds: ["request-1"], queryDigests: ["digest"] },
  data: [{ campaign: { id: "1" } }],
  findings: [],
  recommendations: [],
  warnings: [],
};

test("serializes JSON, NDJSON, and CSV evidence", () => {
  assert.equal(JSON.parse(serializeEnvelope(envelope, "json")).readOnly, true);
  assert.equal(serializeEnvelope(envelope, "ndjson").trim().split("\n").length, 2);
  assert.match(serializeEnvelope(envelope, "csv"), /campaign\.id/u);
});

test("output creates a new file and refuses overwrite", async () => {
  const outputPath = path.join(os.tmpdir(), `google-ads-guard-${process.pid}-${Date.now()}.json`);
  await writeOutput("synthetic\n", outputPath);
  assert.equal(await readFile(outputPath, "utf8"), "synthetic\n");
  await assert.rejects(() => writeOutput("replacement\n", outputPath), /already exists/u);
});
