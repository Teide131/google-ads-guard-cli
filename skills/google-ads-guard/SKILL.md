---
name: google-ads-guard
description: Audit Google Ads exports or accounts with the Google Ads Guard CLI using read-only identity gates, bounded GAQL, provenance, and evidence-backed recommendations. Use for Google Ads account health checks, conversion tracking audits, structure inventories, search-term waste review, guarded budget or bid analysis, saved report explanation, and GAQL reporting where no account mutation is authorized.
---

# Google Ads Guard

Use this skill to obtain or interpret Google Ads evidence while keeping account access read-only.

## Non-negotiable boundary

- Never describe a recommendation as an applied change.
- Never create, update, remove, upload, mutate, pause, enable, change budgets, or change bids.
- Never place access tokens, developer tokens, client secrets, refresh tokens, cookies, or private keys in a profile, command argument, report, log, or chat.
- Treat account ID alone as insufficient identity. Require the configured ID, name, currency, and timezone to match API readback.
- Use `doctor` before a first live read. It validates locally and makes no network call.
- Use explicit date bounds. State the exact period and timezone in conclusions.
- Label each factual conclusion `confirmed`, `unconfirmed`, or `unknown`. Name the missing fact for anything unconfirmed or unknown.

## Workflow

1. Determine whether the source is a saved export or a live read.
2. For an export, inspect provenance before analysis. If customer identity, period, timezone, query, or request ID is missing, report the missing field.
3. For a live read, validate the absolute profile path with `doctor`; do not inspect secret values.
4. Choose the narrowest fixed command. Prefer `snapshot` or `audit` over raw `query`.
5. If raw GAQL is necessary, place exactly one bounded `SELECT` query in an absolute-path file and use `--allow-raw-query`.
6. Save evidence to a new absolute output path. Never overwrite a previous report.
7. Separate findings from recommendations. Show evidence, consequence, missing facts, and next verification.
8. Stop after proposals. A separate tool and explicit action-time approval would be required for any future account change.

## Command routing

- Profile boundary: `google-ads-guard --profile <absolute-path> doctor`
- Conversion configuration: `audit tracking <customer-id>`
- Structural inventory: `audit structure <customer-id>`
- Structural/tracking score: `health <customer-id>`
- Campaign performance evidence: `snapshot <customer-id> --start <date> --end <date>`
- Search-term candidates: `recommend negatives <customer-id> --start <date> --end <date>`
- Budget evidence: `recommend budget <customer-id> --start <date> --end <date>`
- Bid evidence: `recommend bid <customer-id> --start <date> --end <date>`
- Saved report: `explain <absolute-report>`

Add global `--profile`, `--format`, and `--out` before the subcommand. All filesystem paths must be absolute.

## Interpretation rules

Read [references/recommendation-policy.md](references/recommendation-policy.md) before giving budget, bid, negative-keyword, or health conclusions.

Read [references/output-contract.md](references/output-contract.md) when validating an export, explaining provenance, or handing evidence to another agent.

## Response contract

Lead with the verdict and scope. Then provide:

1. verified account identity and evidence period;
2. confirmed findings with consequences;
3. proposals with confidence and missing facts;
4. the next read-only verification;
5. a clear statement that no Google Ads changes were made.
