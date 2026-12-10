# Reporting a vulnerability

Use **Security → Report a vulnerability** on the GitHub repository. If private reporting is unavailable, open an issue asking for a private contact. Keep vulnerability details, credentials, private URLs and project files out of public issues.

In your private report, include the OpenInline and VS Code versions, operating system, workspace trust state, steps to reproduce with sample code, and potential impact.

If a key may have leaked, revoke it on the server. Select the affected endpoint in VS Code, run **OpenInline: Set or Clear API Key** and submit an empty value. Disable OpenInline while investigating.

During preview, security fixes target the latest revision on `main`. See [Privacy](PRIVACY.md) for what the extension sends and stores.
