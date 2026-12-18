# Changelog

## 0.13.0 (preview)

- Reuse up to 8 suggestions for 30 seconds by default, up from 4 for 15 seconds. Moderate and Aggressive keep up to 32 and 64 suggestions respectively for 2 minutes.
- Reduce automatic requests with optional [Economy Mode](https://docs.openinline.dev/performance/measure/#economy-mode). Choose Moderate or Aggressive in Guided Setup.
- Use [Anthropic Messages](https://docs.openinline.dev/providers/anthropic/) for Claude. Local FIM remains the default.
- Select a service tier for supported hosted models. Session estimates include bundled Claude and Sol pricing. [Compare speed, quality and cost](https://docs.openinline.dev/performance/hosted/).
- Try [persistent WebSockets](https://docs.openinline.dev/providers/responses/#persistent-connections) for OpenAI Responses. HTTP streaming also reuses connections when possible.
- Remove complete outer code fences from instruction-based code suggestions and avoid duplicated Go keywords and closing braces.

## 0.12.0 (preview)

- [Step through a suggestion](https://docs.openinline.dev/configuration/behavior/#accept-a-portion) with Ctrl+Alt+Right and back with Ctrl+Alt+Left (Control+Option on Mac). Choose preview-first or accept-first in User Settings. Both are opt-in. In multiline suggestions, short lines stay together and longer calls can split by argument.
- Set a temporary [session goal](https://docs.openinline.dev/configuration/guidance/#session-goal) for a file from Quick Settings. The target icon indicates an active goal.
- Skip automatic requests on a blank line after a completed Go function at the end of a file. Manual requests still work.
- Filter duplicate Go declarations, misplaced statements and long unfinished copies of adjacent blocks. Optionally check suggested Go method calls against VS Code completions.
- Suppress the same automatic suggestion briefly after Escape. Trigger Completion can request it again.
- Keep the status bar label steady while typing. A delayed spinner shows longer requests without shifting nearby items.

## 0.11.0 (preview)

- Opt into **Additional Language Definitions** for Java, JavaScript, TypeScript, JSX, TSX, Python and Rust. OpenInline can include relevant declarations from up to two other workspace files.
- Adjust prefix, suffix, related source and lookup limits in **Tune Language Settings…**.
- Use **Complete with Instructions** and project conventions in any built-in language.
- See definition lookup timing and how often OpenInline found related code in the performance dashboard.
- Guided Setup keeps your draft when you switch windows. Press Escape in a model ID field or the model list to go back one step.
- Java suggestions can keep a complete statement when the server hits its token limit partway through the next one.
- Java filters long loops of repeated calls and avoids suggesting the same simple name on both sides of an equality check.
- Compare [Java FIM 1.5B and 7B](https://docs.openinline.dev/performance/java-fim/) on real edits and executable tasks.

## 0.10.1 (preview)

- Go keeps existing arguments even after you type part of a method or package function name, stops at the end of a callback and preserves example functions inside raw strings.
- Rust keeps multiline iterator closures, recognizes scoped visibility and `let … else`, and ignores braces inside nested comments.
- JavaScript and TypeScript keep multiline callbacks and handle destructured parameters and inline object types. JSX and TSX avoid repeating closing tags.
- Python preserves list comprehensions, multiline returns and triple-quoted strings. It recognizes decorators and multiline headers.
- Java keeps stream chains together and stops after methods, synchronized blocks and block lambdas. Braces in text blocks no longer end a suggestion early.
- Java, JavaScript, TypeScript and Python drop trailing comments that would hide a closing delimiter already in the editor.
- OpenInline discards unfinished suggestions that contain a model-generated `<|cursor|>` placeholder.
- Markdown hides long runs of the same digit in prose while preserving code, tables and values already in context.

## 0.10.0 (preview)

- The [performance dashboard](https://docs.openinline.dev/performance/measure/) now has four tabs. **Models & Languages** shows the most recently used pair first. Choose **Sort** → **First used** for the previous order.
- [Recent Activity](https://docs.openinline.dev/performance/measure/#recent-activity) shows the last 10 completion attempts when metrics are on. Pause updates, reveal cancelled requests or clear the list without resetting totals. Set `openInline.metricsHistorySize` to keep 1–100 attempts.
- [Guided Setup](https://docs.openinline.dev/configuration/#guided-setup) now appears even with autocomplete off. Choose **Not Now** for a reminder in seven days.
- Setup flags enabled languages without a model when autocomplete is on. You can save offline or check the server’s model list after saving. **Run Diagnostics** now identifies missing selections even when the server is offline.
- [What’s New](https://docs.openinline.dev/troubleshooting/#startup-notifications) offers to open the bundled changelog in VS Code on minor upgrades. Patch updates stay quiet. Choose **Don't Show Again** to turn off future release notices.

## 0.9.0 (preview)

- **Additional Languages** now includes Rust. If you already enabled this group, suggestions in `.rs` files can send nearby code to your server after the upgrade. Add `**/*.rs` to `openInline.exclude` to skip Rust files while keeping the other languages.
- Run **OpenInline: Guided Setup…** to [review optional settings](https://docs.openinline.dev/configuration/#guided-setup) for performance, Go context, languages and privacy before saving.
- Run **OpenInline: Show Last Completion Details** to see whether a request returned a suggestion, stopped, was cancelled or failed. It distinguishes an empty reply from a suggestion you already typed and works with metrics off.
- Enable **Resume Partial Completions** to restore a previously offered remainder when you return to the same position in one editor.
- Try **Go Related Types** to include method signatures and a related struct or interface. Type two characters after the dot to narrow the signatures. An exact method name ranks first. [See the benchmark results](https://docs.openinline.dev/performance/reuse/#go-related-types).
- The performance dashboard shows reuse, estimated wait saved, suppression counts, first-guard acceptances and matching prefix edits. Prefix matches can include typing and paste.

## 0.8.1 (preview)

- The [Go benchmarks](https://docs.openinline.dev/performance/go-fim/#fresh-requests) now grade all 107 cases for each of four checkpoints, including Go FIM 1.5B 8-bit.
- Go and Rust suggestions drop trailing line comments that would hide a closing delimiter after the cursor.
- Markdown keeps commands intact when the opening code fence falls outside the prompt.
- **Cross Editor Cache** can reuse a finished suggestion after you type in a large file, switch tabs and return to the same cursor.
- Go completions reuse parsed declarations and code blocks within each request.
- The performance dashboard reuses calculated timings and pauses refreshes while hidden. Session counts keep updating.
- Cancelled completions release their document context while VS Code retrieves credentials. Large files near the 512 KiB limit need fewer full reads.

## 0.8.0 (preview)

- Choose **Tune Language Settings…** in Quick Settings to adjust context, token limits, typing delay, FIM temperature and code stopping rules [by language](https://docs.openinline.dev/configuration/models/#tune-generation-by-language).
- Try **Complete with Another Model…** for one fresh suggestion from another model on the same server. Your saved selections and switching history stay unchanged.
- Compare latency, acceptance, reuse and estimated costs by model and language in the [performance dashboard](https://docs.openinline.dev/performance/measure/#compare-models-and-languages). Sort comparisons, reset the session or export aggregate statistics without model and language names.
- Enable **Cross Editor Cache** to reuse a finished suggestion when you return to the same cursor in an unchanged file. **Stream Handoff** can wait up to 8 ms for a matching first chunk while typing. Both options default to off. [See the editor benchmarks](https://docs.openinline.dev/performance/reuse/).
- Enable [Go Method Signatures](https://docs.openinline.dev/configuration/context/#go-context-across-files) to include exported getters when completing a selector such as `order.`. This uses the same related files and defaults to off.
- [Opt in to Rust](https://docs.openinline.dev/configuration/languages/#languages-and-file-types) for block stopping, indentation and nested calls before `)?`. Existing Rust users get these rules automatically. OpenInline skips Rust files in `target` directories.
- **Run Diagnostics** now explains when reuse or Go method options are inactive because a required setting is off.

## 0.7.1 (preview)

- Go completions restore missing spaces and respect adaptive line stops even when the prompt starts inside a struct tag.
- Markdown suggestions keep inline commands such as `go test ./... -count=1` intact and handle abbreviations in parentheses.
- Leave the default model blank to use only language-specific models. Check Connection and Run Diagnostics now check just the assigned models.
- Remove a saved selection with **Reset language model…** in Quick Settings, even when the server is offline. Model pickers and User Settings reject malformed IDs.
- Choose a model in Quick Settings before enabling a language. OpenInline explains why the selection is inactive and offers to turn on the missing switch or open Settings.
- **Run Diagnostics** identifies inactive model selections and redundant entries in `openInline.genericLanguages`. The status bar shows **Credential unavailable** when VS Code cannot read the saved key.

## 0.7.0 (preview)

- Choose a model for each language in Quick Settings or map VS Code language IDs to model IDs on the same server with `openInline.languageModels`.
- Pick from up to five recently used models or run **OpenInline: Switch to Previous Model** to compare two models in the same editor. [Watch the Quick Settings demos](https://docs.openinline.dev/configuration/models/#quick-settings-demos).
- Hover over OpenInline to see the active model. Enable `openInline.showModelInStatusBar` to keep it visible beside the status.
- Existing `openInline.markdownModel` selections still work. Run Diagnostics flags this deprecated setting. Choose **Migrate Settings** at startup or run **OpenInline: Migrate Deprecated Settings** to move it into `openInline.languageModels` when ready.
- Check Connection and Run Diagnostics now check the models used by enabled languages. Warm-up follows the active file.

## 0.6.0 (preview)

- Reduce the work OpenInline does on each streamed chunk, especially for longer suggestions.
- Read each Go sibling file once per lookup and count visible editor scans toward the configured lookup budget.
- Cancel pending work when moving the cursor and skip requests cancelled while waiting for Go context or an API key. In a [controlled VS Code replay](https://docs.openinline.dev/performance/results/#go-context-and-cancellation), 0.6.0 sent none of the 48 requests cancelled during Go definition lookup. 0.5.2 sent all 48.
- Keep complete final events and usage receipts when the server omits a trailing newline. Discard partial text when a FIM server reports an error or content filter.
- Preserve distinct blocks with matching headers in additional languages and keep nested calls intact before an existing semicolon.
- Keep balanced parentheses in Markdown link destinations and wait for word boundaries before stopping on repetition.
- Skip excluded Go definition files before opening them and match Unicode package and type names in visible editors.
- Discard stale model lists before opening the picker or reporting a successful connection.
- Use the same cursor marker and stopping rules in the Responses benchmark and the editor. Reject incompatible benchmark resumes.

## 0.5.2 (preview)

- Keep required closing delimiters in nested calls and preserve distinct Go blocks that share a comment or opening line.
- Preserve Markdown images, query strings and numbers when the server splits them across events. Apply the same output limit across languages.
- Keep finished suggestions when a token receipt is late or missing. The dashboard shows how many priced requests reported usage.
- Show generation errors for the active model and cancel stale model discovery when settings or credentials change.
- Preserve one-time instructions across unrelated file changes. Report oversized unsaved buffers in **Run Diagnostics**.

## 0.5.1 (preview)

- Choose the first Go guard with **Show Next Inline Suggestion**, then press Tab. Tab accepts the full suggestion by default. [See the demonstration](https://docs.openinline.dev/configuration/behavior/#accept-the-first-go-guard).
- Suppress suggestions that copy adjacent code or Markdown. For a guided Go request on an indented blank line after a block, the Qwen FIM prompt places the instruction beside the cursor.
- Preserve user settings when VS Code has yet to register a new default after an upgrade.
- Run **OpenInline: Run Diagnostics**, or click **Invalid settings**, to identify a misconfigured setting and check editor eligibility, credential storage and model discovery. [Troubleshooting guide](https://docs.openinline.dev/troubleshooting/).

## 0.5.0 (preview)

- Use instruction-following models for inline suggestions with the opt-in [Responses API mode](https://docs.openinline.dev/providers/responses/). Local FIM remains the default.
- See estimated session cost and token receipt coverage in the [performance dashboard](https://docs.openinline.dev/performance/measure/#estimate-session-cost). Set your own token prices or use the bundled Luna and Terra rates.
- Compare Luna and Terra on 107 frozen Go gaps and 60 Markdown gaps in the [benchmark results](https://docs.openinline.dev/performance/results/#responses-api-results).
- Stop Python suggestions after a completed return expression in automatic mode. Preserve multiline returns and handle longer Markdown code fences when applying sentence stops.
- Compare [oMLX Burst Decode settings](https://docs.openinline.dev/providers/omlx/#burst-decode-for-short-suggestions) and see [completion quality on four additional languages](https://docs.openinline.dev/performance/results/#additional-programming-languages).
- Skip oversized unsaved Go definition files before copying their text. Report malformed UTF-8 and empty HTTP 204 responses as **Invalid response** in the status bar.

## 0.4.0 (preview)

- Use **Complete with Instructions** for one guided Go or Markdown suggestion. Set optional conventions and a Markdown example in `.openinline.json` at the workspace root. You can skip project guidance for one request.
- Strip Seed-Coder FIM and sentence markers when a server returns them in the completion text.
- Compare Go correctness and latency across eight MLX checkpoints and four VS Code extensions in the [performance guide](https://docs.openinline.dev/performance/results/).

## 0.3.0 (preview)

- Enable `openInline.markdown` for short suggestions in documentation and notes. If you previously added `markdown` to `openInline.genericLanguages`, turn on the new setting to keep receiving suggestions.
- Choose a separate writing model with `openInline.markdownModel` or leave it blank to use the code model. Adjust the 24-token Markdown limit with `openInline.markdownMaxTokens`.
- Markdown suggestions normally stop after one sentence. OpenInline recognizes common abbreviations and numbered list markers, preserves periods in fenced code and filters repetitive suggestions.
- Click the OpenInline status bar item to open **Quick Settings** (`openInline.quickSettings`). Switch models, adjust the timeout or toggle code (`openInline.code`) and Markdown separately. **Toggle Autocomplete** still turns all suggestions on or off.
- Skip Go suggestions that repeat the next nonblank line, including when you have already typed part of a function declaration.
- Increase the default generation timeout from 1,500 to 3,000 ms to give larger models more time. Existing `openInline.timeoutMs` overrides still apply.
- Distinguish timeouts, HTTP errors and invalid responses from lost connections in the status bar.

## 0.2.0 (preview)

- Read the text near the cursor without copying the whole file on every edit. The 512 KiB file limit still applies.
- Reuse up to four recent suggestions when you return to the same code. Switching editors clears the cache.
- Reuse Go definition locations when correcting a member name, including after Backspace. Avoid slow lookups on very long identifiers.
- Try `openInline.multiline` set to `adaptive` to stop after a complete line inside a Go expression. The default remains `auto`.
- Keep a closing brace needed by a suggested Go block when the surrounding function is outside the prompt.
- Preserve existing arguments in supported additional languages when the model suggests a nested call.

## 0.1.1 (preview)

- Keep existing closing delimiters and stop at the end of a Go function even when a server sends several lines together. Handle Windows line endings consistently.
- Cancel stale generation when the cursor moves. Reuse matching suggestions without waiting through the typing delay. Skip document preparation for superseded requests when no suggestion is available.
- Reuse Go definition locations while typing a member name. Fall back to visible declarations and retry stalled language providers.
- See first-text latency, reuse, cancellation, lookup timeouts and stopping reasons in the optional performance dashboard.
- Add Marketplace installation instructions, light and dark banners, and [Go benchmarks](benchmarks/README.md) comparing BF16, Q8 and Q4.

## 0.1.0 (preview)

First preview of OpenInline for Go in VS Code.

- Get inline suggestions from a local FIM server, automatically or on demand.
- Optionally enable TypeScript, JavaScript, Python and Java, or add other languages with generic rules.
- Include related Go definitions and exclude files by glob.
- Adjust context size, generation limits and timing for your hardware.
- Track latency, reuse and acceptance in an optional session dashboard.
