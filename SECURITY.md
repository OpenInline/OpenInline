# Security policy

During preview, fixes target the latest revision on main. For a suspected vulnerability, **do not post exploit details, keys, private URLs or project files in a public issue**. Use the repository's Security tab and **Report a vulnerability** when private reporting is available. If that option is missing, request a private contact in a minimal issue without sensitive details. Wait for a private channel before sending the report.

Include affected versions, host OS, trust state, a minimal invented example, expected behavior and observed impact. If a token may have leaked, revoke it at the server, clear the stored key and disable the extension while investigating.

Review [data flow](PRIVACY.md) before enabling remote inference. Use trusted model servers, keep loopback listeners private and verify release checksums. Review generated code before accepting or running it. Never give a model or workspace a credential in a prompt or a URL.

Changes to network routing, authentication, scope filtering, logging or context selection require negative tests for unauthorized requests and disclosure. Release artifacts must pass the file allowlist. Only the release draft job receives repository write permission.
