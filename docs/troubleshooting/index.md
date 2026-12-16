# Troubleshooting

Run **OpenInline: Run Diagnostics** from the Command Palette with the affected file open. If the status bar says **Invalid settings**, click it to run the same check. The **OpenInline Diagnostics** output channel names the first setting that failed validation and explains how to correct it in User Settings. Changes take effect immediately.

With valid settings, the report checks whether the active file can receive suggestions, whether VS Code can read the endpoint’s saved key, and whether the configured models appear in `GET /models`. The report omits credentials, endpoint URLs, model IDs, file paths and document text. To test generation itself, use **OpenInline: Trigger Completion** in a [saved Go sample](../getting-started/index.md#4-fill-a-gap).

An **inactive** setting is saved but currently has no effect. Diagnostics flags language overrides for disabled languages, reuse options when **Completion Cache** is off and both Go context options when **Definitions** is off. You can leave them inactive.

## No setup invitation after updating

Run **OpenInline: Guided Setup…** from the Command Palette. You can review your configuration without turning on suggestions. Starting in 0.10.0, the invitation also appears with autocomplete off. **Not Now** defers it for seven days. Closing the invitation dismisses it for this profile. See [startup notifications](../configuration/index.md#startup-notifications) for details.

## Inspect the last completion

To review several attempts, enable `openInline.metrics`, run **OpenInline: Show Performance Dashboard** and choose [Recent Activity](../performance/measure.md#recent-activity). Select **Show cancelled** if fast typing leaves gaps in the list. The **Diagnostics** tab shows session totals for each stopping reason.

Run **OpenInline: Show Last Completion Details** just after a missing or unexpected suggestion. The notification shows the latest request handled by the provider, its source, any stopping rule and elapsed time. It works with metrics off and makes no server request.

- **Offered** means OpenInline returned text to VS Code. The editor can still hide it.
- **No insertion** means there was nothing to offer. **Server returned no usable text** indicates an empty or whitespace-only response. **Overlap** means the result repeated text after the cursor.
- **Already typed or accepted** means you entered the remaining text before the stream finished. If the final suggestion changed while you were typing, you may see **Suggestion no longer matches the typed prefix** instead.
- **Cancelled** can follow another edit or a cursor move. **Timed out** means generation reached the configured deadline.
- **Cached suggestion** or **Reused stream** identifies where the result came from. A stopping rule can also appear on a useful offer that was shortened.

The command shows the latest attempt across editors. If the provider never ran for the current file, use **Run Diagnostics** to check eligibility.

## Java completion filters

If a Java suggestion disappears or ends sooner than expected, check **Show Last Completion Details**.

- **Output limit** can mean the server reported a token limit. OpenInline can keep a complete statement before a cutoff or withhold an unfinished call. A complete edit can still appear at the limit.
- **Repeated text** can indicate a long loop of identical calls inside one expression. Short chains and repeated literal arguments alone don’t trigger this check.
- **Local text filter** can appear if the only suggestion after `return count == ` is `count`. The check skips `!=`, qualified names and visible simple floating-point or volatile declarations. It uses nearby text and can miss a declaration outside the context window.

## Deprecated settings

**OpenInline: Run Diagnostics** checks for legacy User Settings even if you dismissed the startup notification or the server is offline. It never migrates settings itself. Run **OpenInline: Migrate Deprecated Settings** to [migrate the old Markdown selection](../configuration/index.md#migrating-a-markdown-selection). If the report flags conflicting IDs, compare them in User Settings before removing the old one.

## Read the status bar

Hover over **OpenInline** to check the active model. The [persistent model indicator](../configuration/index.md#check-the-active-model) is optional. The separate confirmation after **Switch to Previous Model** disappears after three seconds with either setting.

Generation errors follow the active model. If you use separate models for code and Markdown, switch back to the affected file to check its status. **Check Connection** tests model discovery. A successful generation clears the model’s error.

| What you see | What to check |
| --- | --- |
| No OpenInline item | Focus a supported file. Check workspace trust and [language settings](../configuration/index.md#languages-and-file-types). Virtual workspaces are unsupported. |
| Invalid settings | Click the status item for the setting name and expected value. Correct it in User Settings, then run diagnostics again. |
| Disabled | Click **OpenInline** and turn on **Autocomplete**. |
| Code off or Markdown off | Open [Quick Settings](../configuration/index.md#quick-settings) and turn on **Code** or **Markdown**. |
| Additional languages off | Turn on `openInline.additionalLanguages` to enable the group. |
| Language not enabled | Turn on **Code** and **Additional Languages** for [built-in languages including Rust](../configuration/index.md#languages-and-file-types). For other programming languages, also add the VS Code language ID to `openInline.genericLanguages`. |
| Manual | Trigger a completion or turn on **Suggest while typing**. |
| Select model | Choose a default model or [assign a model to an enabled language](../configuration/index.md#choose-a-model-by-language). |
| No model assigned | The default is blank and this language has no model. Other languages with a model can still receive suggestions. |
| Paused on battery or power unknown | With `pauseOnBattery` enabled, both states block generation and warm-up. The extension host checks every 30 seconds. |
| Warming up or Generating | Wait for the model to load or the request to finish. Check server activity if this repeats. |
| Timed out | The request exceeded its time limit. For a [larger model](#no-suggestions-after-switching-models), check the generation timeout. |
| HTTP error code | The server replied with an error. Check the code and server logs. |
| Invalid response | Check the [API format](../providers/compatible.md#api-contract) and whether the stream ended early. |
| Credential unavailable | VS Code could not read SecretStorage. Check that your OS credential store is unlocked and accessible to VS Code, then retry. |
| Disconnected | Check that the server is reachable from the extension host. |

## No suggestions after switching models

Run **OpenInline: Run Diagnostics**. An **inactive** selection is saved, but a language setting prevents suggestions. The report names the relevant settings even if the server is offline. For example, Python needs both **Code** and **Additional Languages**. Markdown has its own switch. **Check Connection** checks only models for enabled languages. If some languages have no model, you can assign one in Quick Settings or leave them without suggestions. **Run Diagnostics** also identifies these gaps offline.

If only one language fails, check its exact VS Code language ID and the corresponding entry in [`openInline.languageModels`](../configuration/index.md#choose-a-model-by-language). The model must be available on the same server and support the same [template](../models/index.md#match-the-template). OpenInline does not retry a failed request with another model.

To test the default, choose **Reset language model…** in Quick Settings and select the language. This works even when the server is offline or lacks a model list. If Markdown still uses a previous selection, [check the deprecated Markdown setting](../configuration/index.md#migrating-a-markdown-selection).

**Select Model** lists models the server advertises. Loading a model and generating a suggestion can take longer than the default 3,000 ms. OpenInline waits for generation to finish and discards a timed-out response, even if the server already sent some text.

Try `"openInline.timeoutMs": 5000` in User Settings and run **OpenInline: Trigger Completion** twice in a saved Go file. If only the first request is slow, try `openInline.warmUpModel`. If later requests are slow too, lower `openInline.maxTokens` or try the `compact` context preset. Check **Request timeouts** in the [performance dashboard](../performance/measure.md) to confirm.

If **Switch to Previous Model** reports no previous model, select two different models with the same picker on the current server. [Model history](../configuration/index.md#compare-two-models) is separate for each endpoint and API mode. If a model disappears from the server’s list, select an available model in Quick Settings.

## Connection and authentication

- **Cannot connect.** Check the server’s host and port from the workspace extension host. Include the API base path once. Verify remote HTTPS permission, certificate trust and the final URL. Redirects are blocked.
- **HTTP 401 or 403.** Confirm the selected endpoint and [replace its saved key](../providers/index.md#authentication). Check whether the account can use this model. Avoid pasting tokens into settings or reports.
- **HTTP 404 or empty model list.** Check the base path and whether the server exposes `GET /models`. An empty list can also mean no model was discovered. If only completions are available, enter the exact ID manually.
- **Model listed but no generation.** For Responses mode, check the base URL and whether the model supports streaming at `POST /responses`. For FIM mode, confirm `POST /completions` supports a raw prompt and returns [text choices](../providers/compatible.md#api-contract). Enable `openInline.metrics`, retry and [check the dashboard](../performance/measure.md) for invalid responses, HTTP errors and timeouts.

## Markdown suggestions

Enable `openInline.markdown` in User Settings and check the [file type and language mode](../configuration/index.md#languages-and-file-types). Additional Languages alone does not enable Markdown. OpenInline may withhold new URLs, mentions, CSV rows or repetitive suggestions. With metrics enabled, **Stop · repetition** in the performance dashboard counts detected loops. Increase `openInline.markdownMaxTokens` if a suggestion ends mid-word. Markdown always stops at the first line break.

A model can fill the entire suggestion with zeros. In Markdown prose, OpenInline withholds a number made up of 21 or more copies of the same digit, optionally after one leading digit. If you are writing a literal value, put it in inline code or a fenced block. This check does not apply to source files.

## Enabled but no suggestion

Check `editor.inlineSuggest.enabled` and temporarily disable competing inline providers. You can keep another assistant’s chat features enabled while disabling its inline suggestions. Save the file inside the workspace and check its language mode. Hidden paths, symlink aliases, vendor directories and [excluded paths](../PRIVACY.md#which-files-can-contribute-code) can suppress requests. The file on disk and the current buffer, including unsaved edits, must each fit within 512 KiB. An empty or whitespace-only answer yields no offer.

## Repeated code, explanations or missing fields

Confirm that your model supports fill-in-the-middle (FIM), [match its template](../models/index.md#match-the-template) and disable chat formatting on the server.

A suggestion that copies adjacent text can leave the editor quiet. With metrics enabled, check **Stop · repetition** for a copy above the cursor and **Stop · suffix** for an overlap below it.

If the cursor follows several similar Go checks, give the model the condition and the result you need. For example, try `Return an error when the tile count is negative` with **Complete with Instructions**, or type a short Go comment and trigger a suggestion on the next line. [Guide one suggestion](../configuration/index.md#complete-with-instructions).

For missing Java, JavaScript, TypeScript, Python or Rust members, check [Additional Language Definitions](../configuration/index.md#definitions-for-additional-languages), the active language’s `relatedContextBytes` and the [lookup metrics](../performance/measure.md#definition-lookups). Verify **Go to Definition** or **Go to Type Definition** can find an eligible workspace file.

For missing Go members, verify **Go to Definition** works, check `definitions` and ensure related files are eligible in the same workspace folder. Try opening the sibling file beside the active editor.

## Suggestions stop too early or include an extra line

Check [when OpenInline stops](../configuration/index.md#when-to-stop-a-suggestion). Switch from `singleLine` or `adaptive` to `auto` if you need longer blocks. If Go suggestions often add a second statement, try `adaptive`. Check `openInline.maxTokens` if suggestions end mid-expression.

## Slow or disappearing suggestions

Use the [dashboard guide](../performance/measure.md). Cursor movement and edits can cancel obsolete work. A high cancellation count while typing has a different cause from request timeouts on a stationary cursor.

For a reproducible bug, [file an issue](https://github.com/OpenInline/OpenInline/issues/new/choose) with versions, a synthetic example and the status message. Keep private URLs and code out of reports. [Report vulnerabilities privately](../SECURITY.md).
