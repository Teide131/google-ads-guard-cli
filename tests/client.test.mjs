import assert from "node:assert/strict";
import test from "node:test";
import { GoogleAdsClient } from "../dist/api/client.js";
import { parseProfile } from "../dist/config/profile.js";

function profile(name = "Synthetic Account") {
  return parseProfile({
    profileVersion: 1,
    name: "synthetic-test",
    apiVersion: "v25",
    auth: { type: "environment", developerTokenEnv: "DEV", accessTokenEnv: "ACCESS" },
    managerCustomerId: "0987654321",
    allowedCustomers: [{ id: "1234567890", name, currencyCode: "USD", timeZone: "Etc/UTC" }],
    policy: { maxRows: 100, maxRetries: 1 },
  });
}

const auth = { accessToken: "synthetic-access-token", developerToken: "synthetic-dev-token", principal: "test", principalVerification: "declared", provider: "environment" };

function identityResponse(name = "Synthetic Account") {
  return new Response(JSON.stringify([{ requestId: "identity-request", results: [{ customer: { id: "1234567890", descriptiveName: name, currencyCode: "USD", timeZone: "Etc/UTC", manager: false, testAccount: true, status: "ENABLED" } }] }]), {
    status: 200,
    headers: { "request-id": "identity-header" },
  });
}

test("client verifies identity before query and uses only SearchStream", async () => {
  const requests = [];
  const responses = [identityResponse(), new Response(JSON.stringify([{ requestId: "data-request", results: [{ campaign: { id: "2001" } }] }]), { status: 200 })];
  const client = new GoogleAdsClient(profile(), auth, { fetch: async (url, init) => { requests.push({ url: String(url), init }); return responses.shift(); } });
  const result = await client.query("123-456-7890", "SELECT campaign.id FROM campaign LIMIT 10");
  assert.equal(requests.length, 2);
  assert.ok(requests.every(({ url }) => url === "https://googleads.googleapis.com/v25/customers/1234567890/googleAds:searchStream"));
  assert.equal(requests[0].init.headers["login-customer-id"], "0987654321");
  assert.equal(result.identity.name, "Synthetic Account");
  assert.deepEqual(result.requestIds.sort(), ["data-request", "identity-header", "identity-request"].sort());
});

test("client rejects an account identity mismatch before the user query", async () => {
  let requests = 0;
  const client = new GoogleAdsClient(profile("Expected Name"), auth, { fetch: async () => { requests += 1; return identityResponse("Different Name"); } });
  await assert.rejects(() => client.query("1234567890", "SELECT campaign.id FROM campaign LIMIT 10"), /does not match/u);
  assert.equal(requests, 1);
});

test("client performs a bounded retry and retains request evidence", async () => {
  const responses = [
    new Response(JSON.stringify({ error: { status: "UNAVAILABLE", message: "synthetic outage" } }), { status: 503, headers: { "request-id": "failed-request" } }),
    identityResponse(),
    new Response(JSON.stringify([{ requestId: "data-request", results: [] }]), { status: 200 }),
  ];
  const delays = [];
  const client = new GoogleAdsClient(profile(), auth, { fetch: async () => responses.shift(), sleep: async (ms) => delays.push(ms), random: () => 0 });
  const result = await client.query("1234567890", "SELECT campaign.id FROM campaign LIMIT 10");
  assert.equal(delays.length, 1);
  assert.equal(result.rows.length, 0);
});
