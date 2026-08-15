# Reference review: google-ads-open-cli

Reviewed repository: `Bin-Huang/google-ads-open-cli`

Pinned commit: `cadc567a9b5a0942609a42d94fe5395da32b9960`

Review date: 2026-08-16 (Asia/Shanghai)

## Verified strengths

- Small TypeScript CLI with a clear command surface.
- Apache-2.0 licensing and readable source.
- Useful reporting recipes for campaigns, keywords, search terms, and conversion actions.
- A bundled agent skill that demonstrates how commands can be used from an AI workflow.

## Verified limitations at the pinned commit

1. No automated test suite, GitHub Actions workflow, or GitHub release was present.
2. Local credential JSON supports developer token, OAuth client secret, refresh token, and access token values; secret-bearing command options are also supported.
3. The custom OAuth callback path did not implement a documented state or PKCE verification gate.
4. The code used a custom platform browser-opening helper instead of delegating OAuth to a maintained identity client or installed provider.
5. Documentation stated service accounts were unsupported. Current Google Ads documentation describes service-account authentication for appropriate account setups.
6. Several IDs, dates, status values, segment names, and limits were interpolated into GAQL without a single central schema boundary.
7. Google Ads API `v23` was hard-coded in the reviewed client. Current official examples at review time used `v25`.
8. The HTTP layer did not provide a consistent abort timeout, bounded backoff policy, or complete request-ID evidence contract.
9. The bundled skill primarily provided query recipes; it did not enforce evidence thresholds, account identity readback, missing-fact disclosure, or approval gates for recommendations.

## Product response

Google Ads Guard is an independent implementation with a different operating model:

- read-only by construction;
- no custom OAuth server;
- no stored secrets in profiles;
- exact account identity verification;
- strict input and GAQL validation;
- bounded reliability controls;
- structured provenance;
- pure, testable analysis;
- recommendations that cannot become writes.

This review records technical observations, not a claim that the reference project is unsafe for every user or use case. Its convenience-oriented design and this project's fail-closed operator design serve different goals.

## Authoritative documentation used

- Google OAuth for installed apps: https://developers.google.com/identity/protocols/oauth2/native-app
- Google Ads OAuth overview: https://developers.google.com/google-ads/api/docs/oauth/overview
- Google Ads service accounts: https://developers.google.com/google-ads/api/docs/oauth/service-accounts
- Search and SearchStream: https://developers.google.com/google-ads/api/rest/common/search
- Quotas: https://developers.google.com/google-ads/api/docs/best-practices/quotas
- API errors and request IDs: https://developers.google.com/google-ads/api/docs/best-practices/understand-api-errors
