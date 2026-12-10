# Go Local FIM

Inline Go suggestions for desktop VS Code, backed by a model on the same machine. The extension sends the code before and after your cursor to a local fill-in-the-middle (FIM) endpoint. It can also ask the Go language server for related declarations.

## Try it

1. Start a local server with a FIM-capable model. It must accept OpenAI-style `POST /v1/completions` text requests. Qwen2.5-Coder Base is a good starting point. The server handles quantization, speculative decoding and model loading.
2. In a separate VS Code profile, run **Extensions: Install from VSIX…** and choose `go-local-fim.vsix`. Install the Go extension with gopls for cross-file suggestions. Disable other inline providers in that profile for a clean comparison.
3. Open **Go Local FIM: Open Settings**. The API base defaults to `http://127.0.0.1:8000/v1`. Use **Go Local FIM: Set or Clear API Key** if needed.
4. Run **Go Local FIM: Select Model**. If the server lacks `GET /v1/models`, set the model ID in User Settings. **Check Connection** verifies the model listing without generating code.
5. Open a trusted Go workspace and type in a saved `.go` file. Use the normal VS Code inline suggestion shortcuts, including Tab to accept and Escape to dismiss.

To roll back, disable this extension or switch back to your original profile. To remove a stored key, select its endpoint and submit an empty value in **Set or Clear API Key** before uninstalling.

## Settings

All options use the `goLocalFim.` prefix in User Settings. Workspace settings cannot change the destination or model.

| Option | Behavior |
|---|---|
| `enabled` | Toggle completions without changing other VS Code settings. |
| `endpoint`, `model` | Loopback API base and exact model ID. No request is made until a model is set, except explicit connection and model-list commands. |
| `template` | `qwen` by default. Use `starcoder` for models trained on that marker format. |
| `context` | Prefix / suffix character budgets. `compact` 2048 / 512, `responsive` (default) 3072–4096 / 1024, `balanced` 4096 / 1024, `extended` 8192 / 2048. |
| `definitions`, `lookupMs` | Include up to two related Go files or declarations. Fall back to local context after 20 ms by default. |
| `timeoutMs` | Cancel a generation after 1500 ms by default. Raise for slower hardware. |
| `exclude` | Additional workspace-relative globs such as `["**/generated/**"]`. |
| `metrics` | Opt in to in-memory totals. **Show Session Metrics** shows calls, reuse, cancellations, errors, offers, full acceptances, character counts, prompt bytes and cumulative timings. |

## Privacy and limits

- Only HTTP(S) loopback endpoints are accepted. Redirects are blocked. The server receives source and can log it. Use a server you trust. In remote workspaces, loopback belongs to the workspace extension host.
- Credentials use VS Code SecretStorage per API base. The extension has no telemetry service, prompt logs, repository index or runtime npm dependencies.
- Input is limited to saved Go file paths within trusted workspace folders. Hidden paths, vendor directories, symlink aliases, VS Code file/search exclusions and files larger than 512 KiB are skipped. Unsaved changes in eligible files can be included. Disable definitions for current-file-only prompts.
- Matching edits can reuse a recent result or a live stream. Incompatible edits cancel old work. GPU cancellation depends on how the server handles disconnects.
- Go stopping rules are lexical. Review suggestions in incomplete code and around nested scopes. If suggestions are missing, check the model ID, FIM template, VS Code inline suggestions, exclusion rules and server logs.

## Develop

Use Node.js 22 or 24. Run `npm ci --ignore-scripts`, `npm test`, and `npm run package`. The VSIX is written to the repository root. Run `npm run test:editor` with desktop VS Code and its `code` CLI installed. Override `CODE_CLI` and `CODE_BINARY` for nonstandard paths. The smoke test creates a temporary profile, opens a test window, and uses a loopback fixture server. It needs no model, credentials or Go installation.

MIT licensed. Independently implemented using public VS Code APIs. No third-party extension code, server or model weights are bundled.
