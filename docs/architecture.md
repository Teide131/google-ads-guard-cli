# Architecture

## Trust boundary

```text
local profile (identifiers + policy, no secrets)
       |
       v
strict validation -> credential provider -> principal check
       |                                      |
       +----------------------+---------------+
                              v
                     exact customer allowlist
                              |
                              v
                 API identity readback and match
                              |
                              v
                 guarded SearchStream SELECT
                              |
                              v
        evidence envelope -> offline analysis -> proposals
```

`GoogleAdsClient` is the only network component. Its URL is constructed from an allowlisted API version and normalized 10-digit customer ID, and always ends in `googleAds:searchStream`. No mutation method exists.

`GuardService` composes fixed GAQL recipes, response evidence, and pure analysis functions. Analysis functions have no network or filesystem access.

The CLI is intentionally thin. It validates absolute paths, resolves a profile and credentials only for online commands, and serializes results. Output uses exclusive file creation so a prior report cannot be overwritten.

## Identity contract

Before any user query, the client fetches and compares:

- customer ID;
- descriptive name;
- currency code;
- timezone.

The result is cached only for the lifetime of the process. A mismatch fails closed.

## Recommendation contract

Each proposal includes:

- direction and human-readable action;
- evidence values and thresholds;
- confidence;
- rationale;
- missing facts;
- `requiresApproval: true`.

No recommendation can be converted into a mutation by this package.
