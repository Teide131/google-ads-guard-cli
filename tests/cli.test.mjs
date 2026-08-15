import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import test from "node:test";

const run = promisify(execFile);

test("doctor validates locally without credential resolution", async () => {
  const profilePath = path.resolve("examples/profile.example.json");
  const { stdout } = await run(process.execPath, ["dist/cli.js", "--profile", profilePath, "doctor"], {
    cwd: process.cwd(),
    env: {},
    timeout: 10000,
    windowsHide: true,
  });
  const result = JSON.parse(stdout);
  assert.equal(result.ok, true);
  assert.equal(result.networkCalled, false);
  assert.equal(result.credentialsResolved, false);
});

test("CLI has no mutation-oriented command", async () => {
  const { stdout } = await run(process.execPath, ["dist/cli.js", "--help"], { cwd: process.cwd(), timeout: 10000, windowsHide: true });
  const commandNames = stdout.split(/\r?\n/u)
    .filter((line) => /^  [a-z]/u.test(line))
    .map((line) => line.trim().split(/\s/u)[0]);
  for (const forbidden of ["create", "update", "remove", "upload", "mutate", "apply"]) {
    assert.equal(commandNames.includes(forbidden), false);
  }
});
