# Troubleshooting

Open the affected file and run **OpenInline: Run Diagnostics** from the Command Palette. If the status bar says **Invalid settings**, click it to run the same check.

| Symptom | Where to start |
| --- | --- |
| Nothing appears | [Check file eligibility](#enabled-but-no-suggestion) and [inspect the last attempt](#inspect-the-last-completion) |
| Invalid settings | [Read the diagnostics report](#invalid-settings) |
| Disconnected, HTTP error or missing key | [Connection and authentication](#connection-and-authentication) |
| Wrong model or silence after switching | [Check language overrides](#no-suggestions-after-switching-models) |
| Repeated or incomplete text | [Repetition and missing context](#repeated-code-explanations-or-missing-fields), [stopping](#suggestions-stop-too-early-or-include-an-extra-line), [Java](#java-completion-filters) or [Markdown](#markdown-suggestions) |
| Slow suggestions or timeouts | [Check timing and limits](#slow-or-disappearing-suggestions) |
| Unexpected behavior after an update | [Setup invitations](#no-setup-invitation-after-updating), [release notices](#startup-notifications) or [legacy settings](#deprecated-settings) |

[Look up a status bar message](#read-the-status-bar)

## Invalid settings

Open **View → Output** and select **OpenInline Diagnostics**. Fix the first reported setting in **User Settings** and rerun diagnostics. Changes take effect immediately.

With valid settings, the report checks whether the active file can receive suggestions, whether VS Code can read the endpoint’s saved key, and whether the configured models appear in `GET /models`. The report omits credentials, endpoint URLs, model IDs, file paths and document text. To test generation itself, use **OpenInline: Trigger Completion** in a [saved Go sample](../getting-started/index.md#4-fill-a-gap).

An **inactive** setting is saved but currently has no effect. Diagnostics flags language overrides for disabled languages, reuse options when **Completion Cache** is off and Go context options (including **Go Member Validation**) when **Definitions** is off. You can leave them inactive.

## Enabled but no suggestion

1. Save the file in a trusted workspace and check its [language mode and extension](../configuration/languages.md). Verify **Autocomplete** is on in Quick Settings.
2. Check `editor.inlineSuggest.enabled` and temporarily disable competing inline providers. You can keep their chat features enabled.
3. Check [file exclusions](../PRIVACY.md#which-files-can-contribute-code). Hidden paths, symlink aliases and vendor directories can suppress requests. The saved file and the current buffer, including unsaved edits, must each fit within 512 KiB.
4. Run **OpenInline: Trigger Completion**. If this works but typing doesn’t, check **Suggest while typing**. If it fails, inspect the attempt below.

## Inspect the last completion

To review several attempts, enable `openInline.metrics`, run **OpenInline: Show Performance Dashboard** and choose [Recent Activity](../performance/measure.md#recent-activity). Select **Show cancelled** if fast typing leaves gaps in the list. The **Diagnostics** tab shows session totals for each stopping reason.

Run **OpenInline: Show Last Completion Details** just after a missing or unexpected suggestion. The notification shows the latest request handled by the provider, its source, any stopping rule and elapsed time. It works with metrics off and makes no server request.

- **Offered** means OpenInline returned text to VS Code. The editor can still hide it.
- **No insertion** means there was nothing to offer. **Server returned no usable text** indicates an empty or whitespace-only response. **Overlap** means the result repeated text after the cursor.
- **End of Go function** means OpenInline skipped a blank end-of-file request. **Recently dismissed** means the same insertion was dismissed with Escape. Use **Trigger Completion** to ask again.
- **Cursor moved**, **Bulk edit or blank lines**, **Dismissal cooldown** and **Recent empty result** mean [Economy Mode](../performance/measure.md#economy-mode) skipped an automatic request. **Trigger Completion** bypasses these checks.
- **Go scope or duplicate** means the suggestion would repeat a declaration or put a statement in the wrong scope. **Unknown Go member** comes from optional [Go method checking](../configuration/context.md#checking-go-method-calls).
- **Already typed or accepted** means you entered the remaining text before the stream finished. If the final suggestion changed while you were typing, you may see **Suggestion no longer matches the typed prefix** instead.
- **Cancelled** can follow another edit or a cursor move. **Timed out** means generation reached the configured deadline.
- **Cached suggestion** or **Reused stream** identifies where the result came from. A stopping rule can also appear on a useful offer that was shortened.

The command shows the latest attempt across editors. If the provider never ran for the current file, use **Run Diagnostics** to check eligibility.

## Read the status bar

Hover over **OpenInline** to check the active model. The [persistent model indicator](../configuration/models.md#check-the-active-model) is optional. The separate confirmation after **Switch to Previous Model** disappears after three seconds with either setting.

The label stays **Enabled** or **Manual** while you type. The icon spins after 250 ms of generation and stays active across gaps shorter than 250 ms. Hover to see **Generating** immediately, even during a short request.

Generation errors follow the active model. If you use separate models for code and Markdown, switch back to the affected file to check its status. **Check Connection** tests model discovery. A successful generation clears the model’s error.

| What you see | What to check |
| --- | --- |
| No OpenInline item | Focus a supported file. Check workspace trust and [language settings](../configuration/languages.md#languages-and-file-types). Virtual workspaces are unsupported. |
| Invalid settings | Click the status item for the setting name and expected value. Correct it in User Settings, then run diagnostics again. |
| Disabled | Click **OpenInline** and turn on **Autocomplete**. |
| Code off or Markdown off | Open [Quick Settings](../configuration/index.md#quick-settings) and turn on **Code** or **Markdown**. |
| Additional languages off | Turn on `openInline.additionalLanguages` to enable the group. |
| Language not enabled | Turn on **Code** and **Additional Languages** for [built-in languages including Rust](../configuration/languages.md#languages-and-file-types). For other programming languages, also add the VS Code language ID to `openInline.genericLanguages`. |
| Manual | Trigger a completion or turn on **Suggest while typing**. |
| Select model | Choose a default model or [assign a model to an enabled language](../configuration/models.md#choose-a-model-by-language). |
| No model assigned | The default is blank and this language has no model. Other languages with a model can still receive suggestions. |
| Paused on battery or power unknown | With `pauseOnBattery` enabled, both states block generation and warm-up. The extension host checks every 30 seconds. |
| Warming up or Generating (tooltip) | Wait for the model to load or the request to finish. Check server activity if this repeats. |
| Timed out | The request exceeded its time limit. For a [larger model](#no-suggestions-after-switching-models), check the generation timeout. |
| HTTP error code | The server replied with an error. Check the code and server logs. |
| Invalid response | Check the [API format](../providers/compatible.md#api-contract) and whether the stream ended early. |
| Credential unavailable | VS Code could not read SecretStorage. Check that your OS credential store is unlocked and accessible to VS Code, then retry. |
| Disconnected | Check that the server is reachable from the extension host. |

## Connection and authentication

- **Cannot connect.** Check the server’s host and port from the workspace extension host. Include the API base path once. Verify remote HTTPS permission, certificate trust and the final URL. Redirects are blocked.
- **HTTP 401 or 403.** Confirm the selected endpoint and [replace its saved key](../providers/index.md#authentication). Check whether the account can use this model. Avoid pasting tokens into settings or reports.
- **HTTP 404 or empty model list.** Check the base path and whether the server exposes `GET /models`. An empty list can also mean no model was discovered. If only completions are available, enter the exact ID manually.
- **Model listed but no generation.** For [Responses mode](../providers/responses.md), check the base URL and whether the model supports streaming at `POST /responses`. For [Anthropic](../providers/anthropic.md), check `POST /messages`, the selected model and your access to any paid speed tier. Return `openInline.serviceTier` to `standard` to troubleshoot. For FIM mode, confirm `POST /completions` supports a raw prompt and returns [text choices](../providers/compatible.md#api-contract). Enable `openInline.metrics`, retry and [check the dashboard](../performance/measure.md) for invalid responses, HTTP errors and timeouts.
- **WebSocket enabled but Diagnostics shows HTTPS.** Check that you selected Responses mode, the official OpenAI base and a saved key. A busy socket or failed handshake can send the request over HTTPS instead. If a connection fails after dispatch, OpenInline won’t resubmit the prompt. [Check the connection rules](../providers/responses.md#persistent-connections).

## No suggestions after switching models

- **Missing language.** Open **Quick Settings** and check the active file. Python, for example, needs **Code** and **Additional Languages**. Markdown has its own switch. Diagnostics identifies inactive selections even when the server is offline.
- **Wrong model.** Hover over **OpenInline** to see the active ID. Check the exact VS Code language ID in [`openInline.languageModels`](../configuration/models.md). A language override takes precedence over the default.
- **Model unavailable.** Run **Check Connection**. It checks the model list for enabled languages. All selections must use the same endpoint and API mode, and FIM models must share the [template](../models/index.md#match-the-template). OpenInline won’t retry a failed request with a different model.
- **Return to the default.** Choose **Reset language model…** in Quick Settings. This works offline. For Markdown, a [legacy selection](#migrating-a-markdown-selection) can still take precedence.
- **No previous model.** Select two different models with the same picker. [History](../configuration/models.md#compare-two-models) is separate for each endpoint and API mode.

### Wrong adapter or HTTP 409 in oMLX { #profile-routing }

If the default model returns specialized completions, clear **LoRA Adapter** on the base model, save and reload. Applying a profile in the dashboard also changes the base settings. A profile with no adapter set inherits the base selection.

If only one profile fails with HTTP 409, check the oMLX error for that adapter. Verify its folder and base size, then unload the model after correcting the problem. Other profiles can keep working while one adapter is unavailable.

If a misspelled ID still generates text, check whether oMLX has model fallback enabled. Turn it off when verifying routes. Use the exact IDs shown by **OpenInline: Select Model** and [check the profile setup](../providers/omlx.md#language-profiles).

## Slow or disappearing suggestions

A listed model can still take longer than the default 3,000 ms to generate a suggestion. OpenInline discards a timed-out response even if some text has arrived.

1. Run **OpenInline: Trigger Completion** twice in the affected language. If the first request times out, try `"openInline.timeoutMs": 5000`. If only the first request is slow, optional `openInline.warmUpModel` can help in FIM mode.
2. If every request is slow, [check the dashboard](../performance/measure.md#tune-one-thing-at-a-time). Frequent cancellations while typing have a different cause from timeouts at a stationary cursor.
3. Open **Tune Language Settings…** for the affected file. Try `compact` context or a lower token limit. A language override takes precedence over global settings.

## Suggestions stop too early or include an extra line

Check [when OpenInline stops](../configuration/behavior.md#when-to-stop-a-suggestion). For code, try `auto` for longer blocks or `adaptive` if Go suggestions often add an unwanted statement.

Check [language settings](../configuration/models.md#tune-generation-by-language) before raising the global limit. A language’s `maxTokens` override wins. Clear it to inherit `openInline.maxTokens` for code or `openInline.markdownMaxTokens` for writing.

## Repeated code, explanations or missing fields

In FIM mode, confirm that your model supports fill-in-the-middle, [match its template](../models/index.md#match-the-template) and disable chat formatting on the server.

With Responses and Anthropic Messages, OpenInline [removes a complete code fence](../providers/responses.md#cleaning-up-code-suggestions) in supported programming languages. An unfinished block, a mismatched language label or several competing blocks can leave no insertion. Check the token limit if the model frequently stops before the closing fence.

A suggestion that copies adjacent text can leave the editor quiet. With metrics enabled, check **Stop · repetition** for a copy above the cursor and **Stop · suffix** for an overlap below it.

If the cursor follows several similar Go checks, give the model the condition and the result you need. For example, try `Return an error when the tile count is negative` with **Complete with Instructions**, or type a short Go comment and trigger a suggestion on the next line. [Guide one suggestion](../configuration/guidance.md#complete-with-instructions).

For missing Java, JavaScript, TypeScript, Python or Rust members, check [Additional Language Definitions](../configuration/context.md#definitions-for-additional-languages), the active language’s `relatedContextBytes` and the [lookup metrics](../performance/measure.md#definition-lookups). Verify **Go to Definition** or **Go to Type Definition** can find an eligible workspace file.

For missing Go members, verify **Go to Definition** works, check `definitions` and ensure related files are eligible in the same workspace folder. Try opening the sibling file beside the active editor.

## Java completion filters

If a Java suggestion disappears or ends sooner than expected, check **Show Last Completion Details**.

- **Output limit** can mean the server reported a token limit. OpenInline can keep a complete statement before a cutoff or withhold an unfinished call. A complete edit can still appear at the limit.
- **Repeated text** can indicate a long loop of identical calls inside one expression. Short chains and repeated literal arguments alone don’t trigger this check.
- **Local text filter** can appear if the only suggestion after `return count == ` is `count`. The check skips `!=`, qualified names and visible simple floating-point or volatile declarations. It uses nearby text and can miss a declaration outside the context window.

## Markdown suggestions

Enable `openInline.markdown` in User Settings and check the [file type and language mode](../configuration/languages.md#languages-and-file-types). Additional Languages alone does not enable Markdown. OpenInline may withhold new URLs, mentions, CSV rows or repetitive suggestions. With metrics enabled, **Stop · repetition** in the performance dashboard counts detected loops. If a suggestion ends mid-word, [check the active token limit](#suggestions-stop-too-early-or-include-an-extra-line). Markdown always stops at the first line break.

A model can fill the entire suggestion with zeros. In Markdown prose, OpenInline withholds a number made up of 21 or more copies of the same digit, optionally after one leading digit. If you are writing a literal value, put it in inline code or a fenced block. This check does not apply to source files.

## After an update

### No setup invitation after updating

Run **OpenInline: Guided Setup…** to [review your settings](../configuration/index.md#guided-setup), even with autocomplete off.

### Startup notifications

OpenInline shows at most one notice per launch. A due [Markdown migration reminder](#migrating-a-markdown-selection) takes priority, followed by Guided Setup and then What’s New.

- **Guided Setup** appears even with autocomplete off if you haven’t already opened setup or received the invitation. Choose **Not Now** to see it again on the first eligible launch at least seven days later. Opening setup manually cancels the reminder. Closing the invitation or choosing **Don't Show Again** ends reminders for this profile. The command stays available.
- **What’s New** offers to open the bundled [changelog](../CHANGELOG.md) inside VS Code on minor upgrades. Closing the notice skips that release. **Don't Show Again** turns off future release notices. To restore them, enable `openInline.showWhatsNew` in User Settings. Fresh installs and patch updates get no separate release notice.

Version tracking starts in 0.10.0. On a direct upgrade from 0.9.0, OpenInline recognizes profiles that already received the Guided Setup invitation, even if you dismissed it. With autocomplete paused, 0.9.0 may have left no invitation record. In that case, look for **View Changelog** on the setup invitation itself.

Dismissing one type of notice leaves the others unchanged.

### Rust suggestions after upgrading

Since 0.9.0, **Additional Languages** includes Rust even if you previously enabled the group without Rust. To exclude Rust, add `**/*.rs` to `openInline.exclude`. Removing `rust` from Generic Languages alone won’t disable it.

### Deprecated settings

**Run Diagnostics** flags legacy settings without changing them. It works even if the server is offline or you dismissed a reminder.

### Migrating a Markdown selection

`openInline.markdownModel` has been deprecated since 0.7.0. Your existing selection still works. Choose **Migrate Settings** in the startup notification or run **OpenInline: Migrate Deprecated Settings** from the Command Palette.

OpenInline copies the model ID into the `markdown` entry of `openInline.languageModels`, verifies the saved map, then removes the old setting. Other language selections stay in place. An empty or matching legacy setting only needs removal. The command changes User Settings and leaves workspace settings alone.

If the two IDs differ, OpenInline uses the map and preserves both values. Review them in User Settings, keep the desired ID in the `markdown` entry and remove `openInline.markdownModel`. [See the two-model example](../configuration/languages.md#use-a-different-model-for-writing).

**Remind Me Later** and closing the notification defer the next prompt for seven days the first time and 30 days thereafter. **Don't Show Again** hides only this migration in the current profile. [Run Diagnostics](#invalid-settings) still flags the old setting and explains what to do.

## Report a problem

For a reproducible bug, [file an issue](https://github.com/OpenInline/OpenInline/issues/new/choose) with versions, a synthetic example and the status message. Keep private URLs and code out of reports. [Report vulnerabilities privately](../SECURITY.md).
