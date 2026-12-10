# Privacy and data flow

OpenInline runs in the VS Code workspace extension host. There is no analytics backend. Only enable completions for code that you are allowed to send to the configured server.

## What leaves the editor

- With a model selected, automatic or manual generation sends a FIM prompt, model ID, stream flag, token cap and temperature to `POST /completions` under your API base. The prompt can include unsaved edits, comments, secrets in source, nearby code and filenames. Template and context limits are described in the [settings reference](README.md#settings-reference).
- With definitions enabled, the extension asks installed language providers about symbols. It may include up to two other Go files or excerpts from the same workspace folder, including a visible sibling. Small files up to 2048 bytes can be included whole. Longer excerpts are capped at 3072 bytes each. Set `openInline.definitions` to false for current-file-only prompts. Other extensions have their own privacy policies.
- The extension requires trust, a saved file path inside the workspace, and a Go editor. It skips hidden paths, vendor folders, aliases through symlinks, files above 512 KiB, matching VS Code file/search exclusions and `openInline.exclude` patterns. An ignored file in Git is not necessarily excluded. Use explicit globs and avoid putting credentials in source.
- Model selection and connection checks request `GET /models` without a code prompt. Optional warm-up sends `// OpenInline warm-up` and requests one token, even when automatic suggestions are off. The server may bill, log or retain requests. Closing a stream does not guarantee that server computation stops.

## Controls

Only loopback HTTP(S) endpoints are accepted by default. A remote workspace uses the **extension host's** network and power source. Loopback can also point to a tunnel or a forwarding proxy. Verify who operates your server. To use a remote host, choose a trusted HTTPS API and explicitly enable `openInline.allowRemoteEndpoint` in User Settings. Remote access permits transmission of the same source context. Redirects are refused. Workspace settings cannot authorize it.

Keys are stored by normalized API base using VS Code SecretStorage. The server receives its own bearer token. To delete it, select the same base and submit an empty value in **Set or Clear API Key** before removing the extension or disabling remote access. Keys do not follow a change of publisher or extension ID.

One matching completion and its document context can remain in memory for 15 seconds after generation. Disable `openInline.completionCache` to turn off that reuse. The definition lookup has a separate in-memory cache invalidated by edits and relevant changes. There is no on-disk index or prompt log. The opt-in dashboard stores counts and up to 100 latency samples in memory. Disable metrics or reload the window to clear them.

Battery detection is opt-in. It reads the local power supply interface on Linux, runs pmset on macOS or queries Windows Forms power status using noninteractive Windows PowerShell. It sends no battery data to the server.

Disable the extension to stop its activity completely. For suspected data exposure, follow [security reporting](SECURITY.md).
