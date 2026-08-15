import assert from "node:assert/strict";
import test from "node:test";
import { campaignSnapshotQuery, searchTermsQuery, structureQueries } from "../dist/gaql/recipes.js";

test("fixed recipes include validated dates and bounded limits", () => {
  const snapshot = campaignSnapshotQuery({ start: "2026-07-01", end: "2026-07-31", limit: 100, segments: ["device"] });
  assert.match(snapshot, /segments\.device/u);
  assert.match(snapshot, /LIMIT 100$/u);
  assert.match(searchTermsQuery({ start: "2026-07-01", end: "2026-07-31", limit: 50 }), /LIMIT 50$/u);
  assert.ok(Object.values(structureQueries(75)).every((query) => query.endsWith("LIMIT 75")));
});

test("recipe rejects a non-allowlisted segment", () => {
  assert.throws(() => campaignSnapshotQuery({ start: "2026-07-01", end: "2026-07-31", limit: 100, segments: ["date; DROP"] }));
});
