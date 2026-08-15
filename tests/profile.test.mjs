import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { parseProfile } from "../dist/config/profile.js";

const examplePath = path.resolve("examples/profile.example.json");

test("example profile is valid and contains no credential value fields", async () => {
  const raw = JSON.parse(await readFile(examplePath, "utf8"));
  const profile = parseProfile(raw);
  assert.equal(profile.apiVersion, "v25");
  assert.equal(profile.auth.type, "gcloud");
  assert.equal(profile.allowedCustomers[0].id, "0987654321");
  assert.equal("accessToken" in raw.auth, false);
  assert.equal("developerToken" in raw.auth, false);
});

test("profile parser rejects unknown keys and duplicate customers", async () => {
  const raw = JSON.parse(await readFile(examplePath, "utf8"));
  assert.throws(() => parseProfile({ ...raw, surprise: true }), /unsupported keys/u);
  assert.throws(() => parseProfile({ ...raw, allowedCustomers: [raw.allowedCustomers[0], raw.allowedCustomers[0]] }), /duplicate/u);
});
