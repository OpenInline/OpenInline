# Privacy

OpenInline runs in the VS Code workspace extension host. It has no telemetry service. Your inference server can log requests and retain text, including unsaved edits.

## What the server receives

| Action | Request |
|---|---|
| FIM suggestion (default) | `POST /completions` with the model ID, prompt, token limit, temperature and streaming flag. |
| Responses API suggestion (opt-in) | `POST /responses` with the model ID, cursor-marker instructions, surrounding text, output limit and `store: false`. Optional reasoning and service tier settings depend on the model. |
| Anthropic Messages suggestion (opt-in) | `POST /messages` with system instructions, the surrounding text and cursor marker, model ID, output limit and applicable effort, thinking and speed settings. |
| Set Session Goal… | Your goal accompanies ordinary suggestions and Trigger Completion for this file until cleared. Setting it sends no request by itself. |
| Complete with Instructions | The same completion request, including your one-time instruction and any active convention or Markdown example you choose to use. |
| Complete with Another Model… | `GET /models`, then a fresh completion with the model you choose on the same server. This command skips project guidance and does not update your selection history. |
| List server models, switch to the previous model, run Check Connection or run Diagnostics with valid settings | `GET /models` without source code. **Reset language model…** uses saved settings and skips this request. |
| Optional FIM model warm-up | A one-token request with the fixed prompt `// OpenInline warm-up`. This can run in manual mode or after a reset changes the active model. |

Requests use the configured API base and its saved key, if present. OpenInline uses `x-api-key` for Anthropic and bearer authentication for FIM and Responses.

With `openInline.responsesWebSocket` enabled and remote access allowed, OpenInline can send Responses requests over `wss://api.openai.com/v1/responses` only for the official OpenAI base. It authenticates in the handshake. Each request contains its own prompt without a previous response ID. The connection closes after 60 seconds idle or when settings or credentials change. If the handshake fails, OpenInline can use HTTPS instead. Cancelling during the handshake prevents either transport from sending the prompt. OpenInline never retries a dispatched WebSocket prompt automatically.

For all modes, the server controls retention and billing. With reuse enabled, a cancelled request can stay open for up to 80 ms so a matching edit can reuse it. Otherwise OpenInline closes the stream. The server may continue processing it.

When you open **Complete with Instructions**, OpenInline checks for a saved `.openinline.json` in the active workspace folder’s root. The input box identifies when guidance applies and shows the destination host. On submission, only the current language’s convention and, for Markdown, example can accompany your instruction. Click **Skip project guidance once** to omit both. The file cannot change settings, choose a server or include other files.

Ordinary suggestions, **Trigger Completion** and warm-up never read this file. Guided requests bypass suggestion reuse. OpenInline discards the one-time instruction after use or cancellation. Review project guidance before using it and keep secrets out of the file. A shared repository can change its contents. Add `**/.openinline.json` to `openInline.exclude` to ignore it.

## Which files can contribute code

Suggestions require a saved file in a trusted workspace folder. Only `.go` files are eligible by default. [Additional languages](https://docs.openinline.dev/configuration/languages/#languages-and-file-types) use the same server. They use current-file context unless you enable Additional Language Definitions. The prompt can contain comments, filenames or credentials.

[Markdown](https://docs.openinline.dev/configuration/languages/#markdown) is off by default. Enabling it sends nearby text from the current document, including unsaved changes, to the same server. OpenInline does not follow links or read linked documents. A guided request can also include your instruction and the Markdown convention or example from `.openinline.json`. Exclude sensitive notes with `openInline.exclude` before enabling it.

With `openInline.definitions` enabled, OpenInline queries installed Go language providers and may include code from up to two other files in the same workspace folder. A visible sibling file can supply a declaration when lookup fails. Files up to 2048 bytes may be sent whole. Excerpts from larger files are limited to 3072 bytes each. Disable this setting to restrict Go suggestions to the current file.

For larger Go files, the optional `openInline.goMethodSignatures` setting can add up to four exported method signatures from elsewhere in the same file to a struct excerpt. The signatures share the 3072-byte limit. This setting defaults to off and requires `openInline.definitions`.

The optional `openInline.goRelatedTypes` setting can include exported signatures with parameters and one additional struct or interface from those same files. After two characters following the dot, only methods matching the typed prefix qualify for added signatures. Nearby names in the current document influence the order. Go Related Types shares the existing excerpt limit and requires `openInline.definitions`.

With `openInline.additionalDefinitions` enabled, OpenInline asks installed VS Code definition and type definition providers about a receiver or call in Java, JavaScript, TypeScript, JSX, TSX, Python or Rust. These extensions have their own privacy policies. OpenInline can open related documents and include filenames, selected declarations, matching members and relevant imports from up to two other files in the same workspace folder. Selection uses text patterns and can include unintended content. The option defaults to off, independently of Go. Markdown and generic languages never use definition lookup.

For either option, `openInline.relatedContextBytes` limits the combined source text from other files to 6,144 UTF-8 bytes by default, with up to 3,072 bytes per file. Filenames and formatting are extra. Zero skips lookup. Review [per-language overrides](https://docs.openinline.dev/configuration/models/#tune-generation-by-language) before relying on the global budget.

For source files, OpenInline skips hidden paths, vendor directories, symlink aliases, files over 512 KiB and paths matching `files.exclude`, `search.exclude` or `openInline.exclude`. For additional languages it also skips `node_modules`, `venv` and `__pycache__`. **Additional Languages** includes Rust. OpenInline skips Rust files in `target` directories. To exclude all Rust files, add `**/*.rs` to `openInline.exclude`. Use explicit [exclusion patterns](https://docs.openinline.dev/configuration/reference/#openinlineexclude) for sensitive files. A `.gitignore` entry alone does not exclude a file.

The project guidance file is the only hidden file read for guided prompts. It must be a regular UTF-8 JSON file of at most 8 KiB. OpenInline skips symbolic links, hard links and files covered by the same exclusion patterns.

## Network and credentials

By default, OpenInline accepts HTTP or HTTPS on `localhost`, `127.0.0.1` or `[::1]`. In remote workspaces, these addresses refer to the extension host. A local proxy or tunnel can forward requests elsewhere.

Remote HTTPS requires `openInline.allowRemoteEndpoint` in User Settings. Workspace settings cannot grant access. OpenInline rejects redirects and URLs containing credentials, queries or fragments.

VS Code SecretStorage keeps a separate key for each normalized API base. To remove a key, select that endpoint and submit an empty value in **OpenInline: Set or Clear API Key** before disabling remote access or uninstalling.

## Guided Setup

Guided Setup keeps your draft in memory and cannot change your endpoint, credentials or remote access permission. Reviewing settings and choosing **Apply changes** require no server check. **Apply and check connection** and **Check connection** request `GET /models` from the displayed host using the saved API key, if present. This check sends no prompts or file contents.

Saving settings resumes normal extension behavior. If autocomplete and FIM warm-up are both on, the active model may receive a separate one-token warm-up request immediately.

## Local storage

### Saved in your VS Code profile

- OpenInline stores the highest major and minor version seen in your VS Code profile to avoid repeated release notices. It uses the installed version without checking for updates. **View Changelog** opens the bundled file inside VS Code. **Don't Show Again** turns off `openInline.showWhatsNew` in User Settings.
- VS Code remembers the Guided Setup invitation status in your profile. **Not Now** stores a reminder time seven days ahead. Opening setup manually clears a pending reminder.
- VS Code stores the next reminder time or dismissal for the Markdown settings migration in your profile. You can still run the migration command after dismissing the reminder.
- VS Code stores the last 32 model changes made through the model pickers and switch command in your profile. IDs entered in Guided Setup do not enter this history. Each record contains model IDs, the language or default selection, whether the previous choice was inherited, and a hash of the endpoint and API mode. OpenInline does not add API keys, prompts or document paths to this history. OpenInline does not sync it through Settings Sync.

### Kept in memory during editing

- A session goal stays in memory for its open document. One-time instructions, one-time model choices and warm-up skip it. Changing OpenInline settings or credentials, clearing the goal or closing the document removes it. The goal is excluded from statistics.
- Escape temporarily records a digest of the proposed line for the last dismissal in the editor. It expires after eight seconds. Partial acceptance keeps the current suggestion and verified step positions in memory to support stepping back. Switching editors clears both.
- Optional Go member checking asks VS Code for completions. For incomplete lists, it may request the receiver’s type definition and hover information for an eligible workspace file or Go standard library source under a local Go installation. VS Code may briefly open that file. Each provider follows its own privacy policy. OpenInline does not add the member list or hover text to the model prompt.
- **Show Last Completion Details** keeps only the latest outcome, reuse and stop labels, definition lookup outcome and timing, elapsed time and any HTTP status in memory. It works independently of metrics. It records no filenames, prompts, generated text, server messages or model names.
- The completion cache keeps suggestions and surrounding text in memory. By default it holds up to 8 suggestions for 30 seconds each. Moderate Economy Mode holds up to 32 suggestions and Aggressive holds up to 64, both for 2 minutes each. Reusing a suggestion does not extend its lifetime. Disable `openInline.completionCache` to prevent reuse.
- Switching editors clears the completion cache unless you enable `openInline.crossEditorCache`. That option keeps only finished current-file results for an exact revisit. OpenInline rechecks permissions before reuse. With `openInline.resumePartialCompletions` enabled, the cache also remembers the cursor position and prefix length for the latest offered remainder in that editor. Partial reads also retain the document version.
- Economy Mode uses local edit timing and categories. Its five-second empty-result check records only the position, document version and expiry.
- OpenInline can reuse definition locations for up to 15 seconds while you type or correct a member name. It checks permissions and reads the current declaration before including it. Other edits and relevant file or configuration changes invalidate the cache.

### Optional session metrics

- Optional metrics request token counts on priced FIM requests and read usage supplied by Responses and Messages servers. The session price estimate uses local settings and bundled rates. Metrics keep counters and up to 100 samples per timing category in memory, including breakdowns by model ID and language ID. The dashboard displays those IDs. Matching prefix counts compare edits with an existing cached suggestion locally. Metrics contain no prompts or suggestions. Turn off `openInline.metrics` or reload the window to clear them.
- **Recent Activity** requires metrics. It keeps the latest 10 attempts by default (`openInline.metricsHistorySize`, 1–100), including hidden cancellations. Each entry contains the start time, model and language IDs, elapsed time, definition lookup outcome and timing, and status labels. It contains no filenames, document text, generated text or raw server errors. Pausing keeps an additional in-memory copy of up to the same number of rows until you resume or close the dashboard. **Clear history** clears both lists. **Reset session** also clears aggregate statistics.

### Saved only when you export

**Export Anonymous Statistics…** saves aggregate counters, timing summaries and cost estimates to the destination you choose. The JSON omits individual attempts, timestamps, model and language names, endpoints, paths, prompts and suggestions. OpenInline does not upload the report. Resetting the session does not delete previously exported files.

OpenInline writes no prompt logs or project index to disk. Optional battery checks run on the extension host. Power information stays on that host.
