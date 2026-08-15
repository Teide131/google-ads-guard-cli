import assert from "node:assert/strict";
import test from "node:test";
import { resolveAuth } from "../dist/auth/provider.js";
import { parseProfile } from "../dist/config/profile.js";

function profile(auth) {
  return parseProfile({
    profileVersion: 1,
    name: "synthetic-test",
    apiVersion: "v25",
    auth,
    allowedCustomers: [{ id: "1234567890", name: "Synthetic", currencyCode: "USD", timeZone: "Etc/UTC" }],
    policy: {},
  });
}

test("environment provider reads only named environment variables", async () => {
  const auth = await resolveAuth(profile({ type: "environment", developerTokenEnv: "TEST_DEV_TOKEN", accessTokenEnv: "TEST_ACCESS_TOKEN", expectedPrincipal: "ci@example.invalid" }), {
    env: { TEST_DEV_TOKEN: "synthetic-developer-token", TEST_ACCESS_TOKEN: "synthetic-access-token-value" },
  });
  assert.equal(auth.provider, "environment");
  assert.equal(auth.principal, "ci@example.invalid");
  assert.equal(auth.principalVerification, "declared");
});

test("gcloud provider uses fixed commands and verifies the principal", async () => {
  const calls = [];
  const auth = await resolveAuth(profile({ type: "gcloud", developerTokenEnv: "TEST_DEV_TOKEN", expectedPrincipal: "operator@example.invalid" }), {
    env: { TEST_DEV_TOKEN: "synthetic-developer-token" },
    runner: {
      async run(file, args) {
        calls.push({ file, args });
        return args.includes("list")
          ? { stdout: "operator@example.invalid\n", stderr: "" }
          : { stdout: "synthetic-short-lived-access-token-value\n", stderr: "" };
      },
    },
  });
  assert.equal(auth.principalVerification, "verified");
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], { file: "gcloud", args: ["auth", "list", "--filter=status:ACTIVE", "--format=value(account)"] });
  assert.equal(calls[1].args[0], "auth");
  assert.equal(calls[1].args[1], "print-access-token");
});

test("gcloud provider fails closed on principal mismatch", async () => {
  await assert.rejects(() => resolveAuth(profile({ type: "gcloud", developerTokenEnv: "TEST_DEV_TOKEN", expectedPrincipal: "expected@example.invalid" }), {
    env: { TEST_DEV_TOKEN: "synthetic-developer-token" },
    runner: { async run() { return { stdout: "different@example.invalid\n", stderr: "" }; } },
  }), /does not match/u);
});
