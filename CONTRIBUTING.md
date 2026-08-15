# Contributing

Contributions must preserve the read-only contract, exact account identity gate, bounded queries, redacted diagnostics, and evidence-backed recommendation schema.

Before submitting a change:

1. Run `npm run verify`.
2. Confirm no URL or method can invoke a Google Ads mutate endpoint.
3. Add tests for new validation, query, transport, or recommendation behavior.
4. Keep fixtures synthetic and free of credentials or real customer data.
5. Document any new API version or field dependency.
