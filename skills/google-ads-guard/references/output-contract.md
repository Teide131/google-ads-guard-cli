# Evidence envelope contract

Every online JSON report should contain:

- `schemaVersion` and `generatedAt`;
- the command and `readOnly: true`;
- profile, API version, authentication provider, and principal verification status;
- verified customer ID, name, currency, and timezone;
- explicit date range when the command is date-bounded;
- request IDs and SHA-256 query digests;
- raw returned data;
- findings, recommendations, and warnings.

Reject or qualify conclusions when material provenance is missing. A request ID is operational evidence, not proof that every expected row was returned. A successful HTTP response is not proof that conversion tracking or business outcomes are correct.

Never copy secrets into the envelope. Store reports at new paths; the CLI deliberately refuses to overwrite an existing file.
