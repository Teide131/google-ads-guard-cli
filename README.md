# Google Ads Guard CLI

An independent, open-source command line tool for **read-only Google Ads evidence, audits, and guarded recommendations**. It is designed for operators and AI agents that need reproducible evidence without giving a reporting tool permission to change an account.

> Status: `0.1.0` is intentionally read-only. It has no create, update, remove, mutate, upload, budget-change, or bid-change command.

## Why this exists

Many Google Ads command line tools make API access convenient but leave important operating controls to the user: secrets may be placed in local JSON or shell history, arbitrary query fragments may be interpolated into GAQL, account identity may be inferred from a customer ID, and recommendations may be presented without provenance or evidence thresholds.

Google Ads Guard turns those controls into product behavior:

- exact customer allowlists with name, currency, and timezone readback;
- a fixed `googleAds:searchStream` transport and bounded `SELECT`-only GAQL;
- no credential values in profile files or CLI arguments;
- identity-aware `gcloud` or environment-token authentication;
- timeouts, limited retries, request IDs, query digests, and redacted errors;
- explicit evidence thresholds and missing-fact lists for every recommendation;
- new-file-only output: existing evidence is never overwritten;
- a bundled Codex skill for evidence-first Google Ads analysis.

The tool is not affiliated with Google, OpenAI, or `google-ads-open-cli`.

## Safety model

The profile contains identifiers and policy, but no token values. A live request is allowed only after all of these checks pass:

1. the profile is structurally valid and names an exact allowed customer;
2. the credential principal matches the configured principal when `gcloud` is used;
3. an identity query returns exactly one account;
4. customer ID, descriptive name, currency, and timezone all match the profile;
5. the requested query is one bounded `SELECT` statement;
6. the request goes only to the SearchStream endpoint.

Recommendations are proposals. Every recommendation contains `requiresApproval: true`; this package has no mutation transport.

## Install

Requires Node.js 20 or newer.

```bash
npm install
npm run verify
npm link
```

Copy `examples/profile.example.json` to a private local path, replace the synthetic account identity, and keep it outside a public repository if the identifiers are sensitive.

Set only the developer token in the environment when using the recommended `gcloud` provider:

```powershell
$env:GOOGLE_ADS_DEVELOPER_TOKEN = "set-in-your-current-secure-session"
gcloud auth login --scopes=https://www.googleapis.com/auth/adwords
```

The CLI invokes `gcloud` with fixed arguments, verifies the active account against `expectedPrincipal`, and requests a short-lived access token. Google also documents service-account authentication; a service account can be activated in `gcloud` and pinned as the expected principal. See the official [OAuth overview](https://developers.google.com/google-ads/api/docs/oauth/overview) and [service-account guide](https://developers.google.com/google-ads/api/docs/oauth/service-accounts).

The `environment` provider is available for CI. It reads the access token and developer token from named environment variables; it does not persist them.

## Quick start

All profile, query, report, and output paths must be absolute.

```powershell
google-ads-guard --profile D:\private\google-ads-guard.json doctor

google-ads-guard --profile D:\private\google-ads-guard.json snapshot 1234567890 `
  --start 2026-07-01 --end 2026-07-31 --segment device

google-ads-guard --profile D:\private\google-ads-guard.json audit tracking 1234567890
google-ads-guard --profile D:\private\google-ads-guard.json audit structure 1234567890
google-ads-guard --profile D:\private\google-ads-guard.json health 1234567890

google-ads-guard --profile D:\private\google-ads-guard.json recommend negatives 1234567890 `
  --start 2026-07-01 --end 2026-07-31
```

`doctor` and `profile validate` never resolve credentials and never call Google Ads.

For a custom query, put GAQL in a file rather than a shell argument:

```powershell
google-ads-guard --profile D:\private\google-ads-guard.json query 1234567890 `
  --file D:\private\campaign-query.gaql --allow-raw-query `
  --out D:\evidence\campaigns-2026-08-16.json
```

The query validator rejects comments, separators, mutation-like keywords, multiple `SELECT`/`FROM` clauses, unbounded row counts, and unsupported row limits. Google documents the Search and SearchStream behavior in the [reporting guide](https://developers.google.com/google-ads/api/rest/common/search).

## Commands

| Command | Network | Purpose |
|---|---:|---|
| `doctor` | No | Validate profile and show the declared boundary |
| `profile validate` | No | Strict schema and unknown-key validation |
| `snapshot` | Yes | Campaign metrics for an explicit date range |
| `audit tracking` | Yes | Conversion-action configuration evidence |
| `audit structure` | Yes | Campaign, group, ad, keyword, and negative inventory |
| `health` | Yes | Tracking and structural health score; not a performance score |
| `recommend negatives` | Yes | Threshold-qualified search-term review candidates |
| `recommend budget` | Yes | Target-ROAS evidence screening only |
| `recommend bid` | Yes | Target-CPA evidence screening only |
| `query` | Yes | One explicitly acknowledged bounded GAQL `SELECT` |
| `explain` | No | Summarize a saved JSON evidence envelope |

Output formats are JSON, NDJSON, and CSV. CSV is available only when `data` is an array. Every online result includes the verified account identity, API version, principal status, request IDs, query digests, generation time, findings, recommendations, and warnings.

## What was improved over the reference project

The design review used `Bin-Huang/google-ads-open-cli` at commit `cadc567a9b5a0942609a42d94fe5395da32b9960` as a public reference, then implemented an independent codebase.

| Area | Reference limitation at reviewed commit | Guard design |
|---|---|---|
| Credentials | Long-lived credential JSON and secret-bearing CLI options are supported | Profile contains variable names only; secrets come from environment or fixed `gcloud` calls |
| OAuth | Local callback flow lacks a documented state/PKCE gate | Delegates interactive OAuth to Google Cloud CLI; no custom callback server |
| Account boundary | Customer IDs can be supplied directly | Exact allowlist plus ID/name/currency/timezone API readback |
| GAQL | Several user values are interpolated into query strings | Validated identifiers, dates, segments, enums, limits, and a guarded raw-query file path |
| API lifecycle | Version is hard-coded in source | Strict profile version allowlist, with `v25` in the example |
| Reliability | Limited timeout/retry/request-ID evidence | Abort timeout, bounded retry, backoff, request IDs, and query SHA-256 digests |
| Recommendations | Query cookbook; limited decision gates | Thresholds, consequences, missing facts, confidence, and mandatory approval flag |
| Testing/release | No test suite or release workflow found at the reviewed commit | Cross-platform CI, fake-transport tests, package scan, and deterministic verification |

The review is documented in [docs/reference-review.md](docs/reference-review.md).

## Development

```bash
npm install --ignore-scripts
npm run verify
npm pack --dry-run
```

Tests use synthetic fixtures and a fake HTTP transport. They do not require a Google Ads account, OAuth token, developer token, or network request.

The public-package scan checks candidate Git files and the package manifest for secret patterns, machine-specific paths, credential files, mutation endpoints, and unintended build residue.

## Known limits

- No live-account verification is included in the automated test suite.
- A valid Google Ads developer token and an authorized OAuth principal are still required for live reads.
- SearchStream quota and response behavior remain governed by Google Ads API limits; request failures preserve request IDs when the server supplies them. See Google's [quota guidance](https://developers.google.com/google-ads/api/docs/best-practices/quotas) and [API error guide](https://developers.google.com/google-ads/api/docs/best-practices/understand-api-errors).
- Recommendation rules are deliberately conservative and are not a replacement for conversion-quality, attribution, business-margin, or experiment analysis.
- `0.1.0` does not plan, stage, or execute account mutations.

## License

MIT. See [LICENSE](LICENSE).
