# Configure suggestions

Run **OpenInline: Open Settings** or paste the keys you need into **Preferences: Open User Settings (JSON)**. OpenInline ignores workspace overrides for `openInline.*`.

## Guided setup

Run **OpenInline: Guided Setup…** from the Command Palette or choose **Guided Setup…** in Quick Settings. The walkthrough starts with your saved preferences and shows the destination host. **Recommended** is a suggestion. You decide which switches to turn on.

1. **Performance and responsiveness** — Use **Autocomplete** to pause or resume all suggestions. You can leave it off while you configure the other options. Enable **Completion Cache** to see [partial completion and tab reuse](../performance/reuse.md#returning-to-a-partial-suggestion). Review Stream Handoff, battery use and optional FIM warm-up.
2. **Go context** — **Definitions** can send code from up to two other files, including entire small files. Enable it to review [Go Related Types](#go-context-across-files). Neither option is recommended automatically for remote servers.
3. **Languages and models** — Enable **Markdown** and **Additional Languages** independently. Additional Languages includes Rust, JavaScript, TypeScript, JSX, TSX, Python and Java. **Choose models by language…** accepts a default ID or a language override. Clear an override to use its fallback. A model selection never enables a language. After enabling Additional Languages, you can separately opt into [Additional Language Definitions](#definitions-for-additional-languages).
4. **Insights and appearance** — Choose whether to keep [session metrics and recent activity](../performance/measure.md#recent-activity) in memory or display the active model ID in the status bar.

Select a setting to toggle it. **Next** keeps your choices in the draft. **Skip this step** restores that step’s saved values. Use **Back** to revisit a step. You can switch windows to start your model server or look up a model ID without losing your place.

In a model ID field, ++esc++ takes you back to the model list. Press ++esc++ in the list to return to **Languages and models** with your draft intact. On a main setup step or **Review changes**, ++esc++ discards the whole draft.

On **Review changes**, select a change to edit it. If autocomplete is on and an enabled language has no model, select the warning to return to step 3. A language override works even without a default model.

- **Apply changes** saves to User Settings without checking the server.
- **Apply and check connection** saves first, then requests the model list from the displayed host. With no edits, choose **Check connection**. The check sends no file contents and works with autocomplete off. Your changes stay saved if the check fails.

![Guided Setup starts with Autocomplete off. The user selects Autocomplete and six other options, reviews them and applies the changes.](../assets/guided-setup.gif){ loading=lazy width=1152 height=720 }

Guided Setup cannot enable remote access. To browse available models, use [Quick Settings](#quick-settings). With **Autocomplete** and **Warm Up Model** enabled, either save option can trigger a separate one-token FIM warm-up, even in manual mode.

## Startup notifications

OpenInline shows at most one notice per launch. A due [Markdown migration reminder](#migrating-a-markdown-selection) takes priority, followed by Guided Setup and then What’s New.

- **Guided Setup** appears even with autocomplete off if you haven’t already opened setup or received the invitation. Choose **Not Now** to see it again on the first eligible launch at least seven days later. Opening setup manually cancels the reminder. Closing the invitation or choosing **Don't Show Again** ends reminders for this profile. The command stays available.
- **What’s New** offers to open the bundled [changelog](../CHANGELOG.md) inside VS Code on minor upgrades. Closing the notice skips that release. **Don't Show Again** turns off future release notices. To restore them, enable `openInline.showWhatsNew` in User Settings. Fresh installs and patch updates get no separate release notice.

Version tracking starts in 0.10.0. On a direct upgrade from 0.9.0, OpenInline recognizes profiles that already received the Guided Setup invitation, even if you dismissed it. With autocomplete paused, 0.9.0 may have left no invitation record. In that case, look for **View Changelog** on the setup invitation itself.

Dismissing one type of notice leaves the others unchanged.

## Quick settings

Click **OpenInline** in the status bar or run **OpenInline: Quick Settings**. Quick Settings switches take effect immediately. The menu stays open while you toggle switches. Press ++esc++ to close the menu.

- **Autocomplete** pauses or resumes all suggestions without changing your language choices.
- **Code** controls Go and any additional programming languages you enabled. For writing only, turn off **Code** and turn on **Markdown**.
- **Suggest while typing** switches between automatic and manual requests.
- **Default model** applies to languages without an override. Use **Markdown model** for writing. A third entry, such as **Model for go**, follows the active code file. See [how overrides work](#choose-a-model-by-language).
- **Tune language settings…** adjusts [generation for the active language](#tune-generation-by-language). **Complete with Another Model…** lets you [try one suggestion](#compare-two-models) without changing saved settings.
- **Request timeout** sets the generation limit for all models. The default is 3,000 ms. Faster suggestions appear as soon as they finish. If a larger model times out, [try a longer limit](../troubleshooting/index.md#no-suggestions-after-switching-models).

[Watch the Quick Settings demos](#quick-settings-demos) or [check the active model](#check-the-active-model) from the status bar.

Opening the menu and listing saved selections under **Reset language model…** work offline. Choose a model entry to request the server’s model list. OpenInline skips duplicate IDs, blank IDs and IDs with leading or trailing whitespace or control characters. IDs in User Settings must fit on one line without control characters. OpenInline trims surrounding spaces. Use **Run diagnostics** to [troubleshoot missing suggestions](../troubleshooting/index.md).

## Choose a model by language

Set a default model and override it for individual languages. OpenInline sends one model ID with each request. Any compatible server that offers multiple models can handle this.

1. In **OpenInline: Quick Settings**, choose **Default model**. **OpenInline: Select Model** opens the same picker.
2. Open a Go file, click **OpenInline** in the status bar and choose **Model for go**. For writing, turn on **Markdown** and choose **Markdown model**.
3. Select a model from the list. Run **OpenInline: Check Connection** to check the IDs, then **OpenInline: Trigger Completion** in each file to try them.

You can save a model before enabling suggestions. For example, open a Python file and run **OpenInline: Quick Settings** from the Command Palette even if the status bar item is hidden. Choose **Model for python**. If Additional Languages is off, choose **Enable Additional Languages** to turn on the whole group, or **Dismiss** to keep the selection inactive. When several settings need attention, choose **Open Settings**. [Run Diagnostics](../troubleshooting/index.md#no-suggestions-after-switching-models) lists inactive selections, including those entered in JSON.

In **User Settings (JSON)**, put the default ID in `openInline.model` and any overrides in `openInline.languageModels`. This example uses [two standalone models on oMLX](../providers/omlx.md#optional-alternatives). OpenInline Go FIM handles Go files. Qwen2.5-Coder handles Markdown and other enabled languages. Both use the default `qwen` template.

```json
{
  "openInline.model": "Qwen2.5-Coder-1.5B-8bit",
  "openInline.markdown": true,
  "openInline.languageModels": {
    "go": "Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit"
  }
}
```

Use the exact model IDs from your server. If it has no `/models` endpoint, enter the IDs manually and skip the connection check. All models share the endpoint, credentials and API mode. In FIM mode they also share a template. If a selected model is unavailable, OpenInline reports the error without retrying on another model.

- **Language IDs** come from VS Code. For example, `typescriptreact` (TSX) and `typescript` are separate entries. A mapping never [enables a language](#languages-and-file-types).
- **Fallback** uses `openInline.model` for languages without a selection. Leave it blank to limit suggestions to languages with a model assigned. **Check Connection** checks the assigned IDs and lists enabled languages without a model. You can leave those languages unassigned.
- **Reset** a language by choosing **Use default model** in its picker. To skip model discovery, choose **Reset language model…** in Quick Settings and select the language. The list shows which model will take over. If you still have a [legacy Markdown selection](#migrating-a-markdown-selection), removing the Markdown override restores that selection first. With `openInline.warmUpModel` on, switching the active file to a different FIM model can trigger a one-token warm-up.

### Tune generation by language

Open a file and choose **Tune Language Settings…** in Quick Settings or the Command Palette. Pick an option and enter a value. Clear a numeric field or select **Use inherited value** for a preset to remove just that override. You can also edit the map directly in User Settings.

Use `openInline.languageSettings` to adjust suggestions for a language without changing its model. For example, keep Go completions deterministic, allow longer Markdown suggestions and delay automatic Python requests while typing.

```json
{
  "openInline.languageSettings": {
    "go": { "temperature": 0 },
    "markdown": { "maxTokens": 48 },
    "python": { "debounceMs": 100, "multiline": "singleLine" }
  }
}
```

Use exact VS Code IDs in User Settings. Each entry can override `context`, `maxTokens`, `debounceMs`, `temperature` (FIM only) and `multiline` (code only). Manual requests skip the typing delay.

- `prefixCharacters` and `suffixCharacters` set the number of UTF-16 units before and after the cursor. A positive length takes precedence over the context preset. Zero uses that side of the preset.
- `relatedContextBytes` caps the combined UTF-8 source text from other files. Zero skips lookup for this language.
- `lookupMs` limits how long to wait for related code, from 1 to 200 ms. The default is 20 ms. Neither lookup setting grants access to other files.

Omitted options inherit your usual settings. Markdown inherits `openInline.markdownMaxTokens` (24 by default). Remove an override to restore that behavior. These settings never enable a language or change the server.

### Check the active model

Hover over **OpenInline** in the status bar to see the full model ID for the active language. The ID reflects your settings, even if the server hasn’t loaded the model yet.

To keep the model visible beside OpenInline, turn on **Show Model In Status Bar** in User Settings. It’s off by default.

```json
{
  "openInline.showModelInStatusBar": true
}
```

The indicator follows the active editor and hides when suggestions are disabled for that language or no model is selected. Long IDs are shortened in the bar. Hover over either item for the full ID or click to open Quick Settings.

### Compare two models

For a single comparison, run **OpenInline: Complete with Another Model…** from the Command Palette or Quick Settings. Choose another model on the same server. OpenInline uses the current language's generation settings, skips cached suggestions and requests one fresh completion. Your usual model takes over on the next request. The choice leaves your model settings and switch history unchanged.

The file must already have suggestions enabled and a model assigned. The alternative must work with your current API mode and template. Loading it may take longer or incur charges. If it fails, OpenInline does not retry on another model.

Open a Go file and choose **Model for go** in Quick Settings. Select one model, then another. Run **OpenInline: Switch to Previous Model** to switch back. Run it again to toggle between the two. In Quick Settings, the same command under **Tools** shows which selection will change.

Each successful switch shows a **three-second confirmation** in the status bar, whether the persistent indicator is on or off.

- **Recently used** lists up to five models from your selections that the server still offers. The three pickers share this list.
- **Language changes** apply only to that language. If you started with the default, switching back restores that link while the default is unchanged.
- **Default changes** affect all languages that use the default. To switch the default back, use the command with no editor open or in a language that followed the default change.
- **Availability** is checked before switching. If the server no longer lists the previous ID, your settings stay unchanged.

History follows the endpoint and API mode in your VS Code profile. OpenInline records changes made through its pickers and switch command. Entering IDs in Guided Setup or editing JSON directly does not add history. You can [assign a keyboard shortcut](#keyboard-shortcuts) for repeated comparisons.

### Quick Settings demos

These clips use sample model IDs. Choose the IDs your server lists.

=== "By language"

    Choose a model for Go, then open a Python file to see that it still uses the default.

    ![Quick Settings shows a Go override and the default model for Python.](../assets/language-models.gif){ loading=lazy }

=== "Recently used"

    Pick the 1.5B model from **Recently used**. Reopen the picker to see it marked **Current**.

    ![The selected 1.5B model moves above the 7B model in Recently used.](../assets/recent-models.gif){ loading=lazy }

=== "Switch back"

    Switch to 7B from Quick Settings, then use the Command Palette to return to 1.5B.

    ![Switch to Previous Model toggles the Go model twice and briefly confirms each change in the status bar.](../assets/previous-model.gif){ loading=lazy }

### Migrating a Markdown selection

`openInline.markdownModel` is deprecated in 0.7.0. Your existing selection still works. Choose **Migrate Settings** in the startup notification or run **OpenInline: Migrate Deprecated Settings** from the Command Palette.

OpenInline copies the model ID into the `markdown` entry of `openInline.languageModels`, verifies the saved map, then removes the old setting. Other language selections stay in place. An empty or matching legacy setting only needs removal. The command changes User Settings and leaves workspace settings alone.

If the two IDs differ, OpenInline uses the map and preserves both values. Review them in User Settings, keep the desired ID in the `markdown` entry and remove `openInline.markdownModel`. [See the two-model example](#use-a-different-model-for-writing).

**Remind Me Later** and closing the notification defer the next prompt for seven days the first time and 30 days thereafter. **Don't Show Again** hides only this migration in the current profile. [Run Diagnostics](../troubleshooting/index.md) still flags the old setting and explains what to do.

## Automatic or manual

By default, OpenInline requests suggestions while you type. For explicit requests only, keep the provider enabled and turn off automatic triggering.

```json
{
  "openInline.enabled": true,
  "openInline.autoTrigger": false,
  "openInline.warmUpModel": false
}
```

**OpenInline: Trigger Completion** invokes VS Code’s inline providers, so another extension may also respond. **OpenInline: Toggle Autocomplete** changes `openInline.enabled` globally and keeps your `openInline.code` and `openInline.markdown` choices. Disabling suggestions also prevents model warm-up. Manual mode alone still permits optional warm-up.

## Accept the first Go guard

Press ++tab++ to insert the full suggestion. When a Go suggestion starts with a simple `if` block that returns, breaks, or continues and more code follows, OpenInline also offers the first guard on its own. Press **Alt+]** (**Option+]** on Mac) for **Show Next Inline Suggestion**, or use the right arrow in the inline suggestion toolbar. Review the shorter preview and press ++tab++ to insert it. **Show Previous Inline Suggestion** takes you back.

![In VS Code, Tab inserts both page-size checks. Cycling to the shorter preview and pressing Tab inserts only the minimum-size check.](../assets/first-go-guard.gif)

For example, a suggestion might check both `i < 0` and `i >= len(items)` before indexing a slice. Accept the full suggestion when both bounds need checking. Choose the shorter preview when the first guard already covers the change you want.

## Complete with instructions

In a saved file with suggestions enabled, place one cursor at the gap. This works in Go, Markdown and the built-in additional languages. Generic languages are excluded. Choose **OpenInline: Complete with Instructions** from the Command Palette or click **OpenInline** in the status bar. Describe the next suggestion in one line and press ++enter++. Use ++tab++ to accept it or ++esc++ to dismiss it.

For example, at `return strings.▏(s, value)`, try `Check whether s ends with value`. A model may suggest `HasSuffix`. The instruction stays out of the file. It applies once, even if you dismiss the suggestion.

On an indented blank line after a Go block, the Qwen FIM template places your instruction beside the cursor in the prompt. When extending a series of checks, name the missing condition and its outcome, such as `Return 5 for tile 4`.

### Project guidance

Save `.openinline.json` at the root of your VS Code workspace folder to share conventions for **Complete with Instructions**. Ordinary autocomplete and **Trigger Completion** ignore this file. Start with one short rule per language and omit sections you don’t need. Use the exact VS Code ID, including `javascriptreact` for JSX and `typescriptreact` for TSX. VS Code suggests the available fields as you type.

**Command-line tool**

```json
{
  "go": {
    "convention": "Write command diagnostics to stderr and reserve stdout for results."
  },
  "markdown": {
    "convention": "Document upgrades using the command forge self-update."
  }
}
```

**Queue worker and its runbooks**

```json
{
  "java": {
    "convention": "Store event timestamps as Instant."
  },
  "python": {
    "convention": "Use timezone-aware UTC timestamps."
  },
  "markdown": {
    "convention": "For production incidents, page the on-call operator using the alias queue-primary."
  }
}
```

The input box shows when project guidance applies. Press ++enter++ without typing to use the convention alone, or add a one-time instruction. Markdown also accepts an optional one-line `example` for a format you want the model to follow.

**When to skip guidance.** Click **Skip project guidance once** when the current task has a different requirement. For example, a successful dry run might post results to `queue-testing` even though production incidents page `queue-primary`. Skip the production rule and type `Use the dry-run channel named in this paragraph`. The next guided request uses the project file again.

- OpenInline reads the saved file when you open **Complete with Instructions**. Changes take effect the next time you open it.
- In a multi-root workspace, each folder has its own file. OpenInline uses only the section for the active language. It does not search parent folders or nested directories.
- Use UTF-8 JSON up to 8 KiB. Each value and one-time instruction must fit on one line of up to 240 characters. If the file is invalid, the input box tells you and you can still enter a one-time instruction.
- Review shared guidance before sending it to your [configured server](../PRIVACY.md#what-the-server-receives). To ignore the file, add `**/.openinline.json` to `openInline.exclude` in User Settings.

## When to stop a suggestion

Keep `openInline.multiline` on `auto` for suggestions that can span several statements. If a Go completion often adds an unwanted second statement, try `adaptive`.

```json
{
  "openInline.multiline": "adaptive"
}
```

In the [Go sample](../getting-started/index.md#4-fill-a-gap), `adaptive` can stop after `return a + b` even if the model continues on the next line. Blank lines, unfinished expressions and other programming languages use the automatic rules. See [how often each mode matched the reference](../performance/results.md#go-stopping-modes).

In `auto` mode, OpenInline uses the file’s language to decide where to stop.

- **Go** keeps arguments already in the editor. If you type `slices.So` before `(values)` and the model suggests `rt(items)`, accepting produces `slices.Sort(values)`.
- **Python** keeps list comprehensions, multiline return expressions, decorators and triple-quoted strings together. A block can end when the next statement returns to the original indentation.
- **JavaScript and TypeScript** can fill a multiline callback inside `items.map()` and keep the closing parenthesis already in the file. In JSX and TSX, a suggestion can return a parenthesized element without duplicating the closing tag after the cursor.
- **Java** keeps multiline stream chains together and recognizes methods, synchronized blocks and block lambdas. For example, a suggestion that fills in `items.forEach(item -> { … });` on a blank line can stop before the next statement. If the server hits its token limit, OpenInline can keep the first complete statement and drop an unfinished tail. See [Java completion filters](../troubleshooting/index.md#java-completion-filters).
- **Rust** keeps closures inside iterator calls and can stop after a `let … else` statement or a `pub(crate)` function.

For code, choose `singleLine` to stop at the first line break. Choose `multiline` to allow longer suggestions. Token limits and safeguards against repeated code still apply.

## Languages and file types

| VS Code language | Eligible extensions | Context |
| --- | --- | --- |
| Go (default) | `.go` | Current file and optional Go declarations |
| [Markdown](#markdown) | `.md`, `.markdown`, `.mkd`, `.mkdn`, `.mdwn`, `.mdown`, `.markdn`, `.mdtxt`, `.mdtext` | Current file |
| TypeScript, TSX | `.ts`, `.cts`, `.mts`, `.tsx` | Current file and [optional definitions](#definitions-for-additional-languages) |
| JavaScript (including Node.js), JSX | `.js`, `.cjs`, `.mjs`, `.jsx` | Current file and [optional definitions](#definitions-for-additional-languages) |
| Python | `.py`, `.pyi`, `.pyw` | Current file and [optional definitions](#definitions-for-additional-languages) |
| Java | `.java` | Current file and [optional definitions](#definitions-for-additional-languages) |
| Rust | `.rs` outside `target` directories | Current file and [optional definitions](#definitions-for-additional-languages) |
| Extra language IDs | Named file types with generic rules | Current file |

With **Code** on, enable **Additional Languages** in [Guided Setup](#guided-setup) or User Settings for [JavaScript, TypeScript, JSX, TSX, Python and Java](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/languages/README.md) plus [Rust](../performance/reuse.md#rust). These languages use current-file context by default.

**Upgrading to 0.9.0?** If you already enabled Additional Languages, Rust suggestions are now active in eligible `.rs` files. To keep other languages enabled while skipping Rust, add `**/*.rs` to `openInline.exclude`. Removing `rust` from Generic Languages no longer turns off Rust suggestions.

Use `openInline.genericLanguages` for extra VS Code language IDs. This example adds Ruby to the group.

```json
{
  "openInline.additionalLanguages": true,
  "openInline.genericLanguages": ["ruby"]
}
```

Ruby uses generic rules. Rust keeps its own rules for indentation, stopping after a completed `match` or `loop`, and avoiding a duplicate `)?` after the cursor.

**Run Diagnostics** flags redundant entries such as `rust` or `python` in `openInline.genericLanguages`. Removing those entries preserves language support. The check leaves your settings untouched.

A file’s language mode must match its type. JSX and TSX use `javascriptreact` and `typescriptreact`. Generic mode rejects extensionless files and the extensions `.go`, `.env`, `.pem`, `.key`, `.p12` and `.pfx`. Review [file exclusions](../PRIVACY.md#which-files-can-contribute-code) before broadening coverage.

## Markdown

Turn on Markdown in User Settings to get short suggestions in documentation, notes and reports. It works with `openInline.additionalLanguages` off. If you previously listed `markdown` in `openInline.genericLanguages`, remove that entry and enable the dedicated switch.

```json
{
  "openInline.markdown": true,
  "openInline.markdownMaxTokens": 24
}
```

Open a saved `.md` file in a trusted workspace. Type `To prevent duplicate submissions, disable the` followed by a space and run **OpenInline: Trigger Completion**. Press ++tab++ to accept a suggestion or ++esc++ to dismiss it. [See examples from notes and issues](../performance/markdown.md#completion-examples).

Markdown suggestions stay on one line and normally stop after one sentence. OpenInline recognizes numbered list markers and common abbreviations such as `Dr.` and `e.g.`. It ignores sentence punctuation in inline code and fenced code blocks, so commands such as `go test ./... -count=1` stay intact. OpenInline can withhold a suggestion if the model repeats a phrase or command flags.

The default limit is 24 tokens per suggestion. If longer examples get cut off, try 48. You can set `openInline.markdownMaxTokens` from 1 to 1,024 or [override the limit by language](#tune-generation-by-language). Increasing the limit does not turn off sentence or line stops. Code settings `openInline.maxTokens` and `openInline.multiline` are independent.

OpenInline checks earlier lines locally for an opening code fence. This keeps sentence stops out of long code blocks without sending more text to the model.

Only text around the cursor in the current document is sent. [Exclude private notes](../PRIVACY.md#which-files-can-contribute-code) before enabling it. OpenInline filters some new URLs, mentions and data rows. Check names, numbers and links before accepting a suggestion.

### Use a different model for writing

Download [Markdown FIM 1.5B](../providers/omlx.md#markdown-fim-15b) or [7B](../providers/omlx.md#markdown-fim-7b) alongside your coding model. In **OpenInline: Quick Settings**, turn on **Markdown** and choose the server’s ID under **Markdown model**. Leave **Default model** as it is. Keep the 24-token limit and [check facts and numbers](../performance/markdown.md#markdown-fim-15b) before accepting.

To use the smaller model from User Settings, add the following entries. Keep any other language IDs you already have in `openInline.languageModels`.

```json
{
  "openInline.markdown": true,
  "openInline.languageModels": {
    "markdown": "Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-8bit"
  }
}
```

To switch back, choose your previous model or **Use default model**. If you still have a [legacy Markdown selection](#migrating-a-markdown-selection), the picker offers **Use saved Markdown model** instead. Reset once more to use the default.

#### Two base models on oMLX

If you prefer the unadapted models, try Qwen2.5-Coder 7B 4-bit for Markdown and 1.5B 8-bit for code. [Download both models for oMLX](../providers/omlx.md#optional-alternatives) and use the IDs your server lists.

```json
{
  "openInline.model": "Qwen2.5-Coder-1.5B-8bit",
  "openInline.markdown": true,
  "openInline.languageModels": {
    "markdown": "Qwen2.5-Coder-7B-4bit"
  },
  "openInline.warmUpModel": true
}
```

If you already use a [Go override](#choose-a-model-by-language), add `markdown` alongside `go` in the same object. Changing the model leaves the token limit unchanged.

Warm-up is optional and off by default. This example enables it so the server can load each model when you first open a file that uses it. In our [switching test](../performance/markdown.md#switching-between-go-and-markdown), oMLX peaked at 7.73 GB with both models loaded.

## Use a Java model

Enable **Code** and **Additional Languages**. Serve [Java FIM on oMLX](../providers/omlx.md#java-fim) or [llama.cpp](../providers/llama-cpp.md#java-fim) and choose **Model for java** from Quick Settings with a Java file open. The model works with current-file context. Cross-file definitions are optional.

## Definitions for additional languages

If a Java suggestion after `catalog.fe` misses `fetchName()`, try **Go to Type Definition** on `catalog`. If VS Code finds the class in your workspace, OpenInline can use its declaration and matching members. The same option supports JavaScript, TypeScript, JSX, TSX, Python and Rust.

In **Guided Setup**, enable **Additional Languages** and then **Additional Language Definitions** under **Languages and models**. This experimental option is off by default. You can also use User Settings. This example gives Java a longer lookup window and keeps Python requests in the current file.

```json
{
  "openInline.additionalLanguages": true,
  "openInline.additionalDefinitions": true,
  "openInline.languageSettings": {
    "java": {
      "prefixCharacters": 4096,
      "suffixCharacters": 768,
      "relatedContextBytes": 1536,
      "lookupMs": 40
    },
    "python": { "relatedContextBytes": 0 }
  }
}
```

OpenInline asks installed VS Code providers about simple member access and calls. It can include a declaration, up to six matching member signatures or fields and up to three relevant imports per file. It favors matching names over imports when space is tight. Multiline declarations and complex types can be missed. Without a timely result, suggestions still work using the current file.

- Only eligible files in the same workspace folder and language family can contribute. JSX can use JavaScript, and TSX can use TypeScript. See [privacy and exclusions](../PRIVACY.md#which-files-can-contribute-code).
- Both definition settings allow up to two related files, with at most 3,072 bytes of source per file. The default combined limit is 6,144 bytes. The filename and prompt formatting are extra.
- A selected suggestion in VS Code’s completion list skips lookup. Custom FIM templates need `{{context}}`. Check the [performance dashboard](../performance/measure.md#definition-lookups) to see how often related code was available.

## Go context across files

When you type `user.`, OpenInline can ask a Go language provider such as `gopls` for the receiver or type definition. A visible sibling declaration can help if lookup fails. It considers up to two related files in the same workspace folder. While you type or correct a member name, OpenInline can reuse the definition location for up to 15 seconds. It reads the declaration again before sending it. Selecting an item in VS Code’s suggestion list skips the lookup.

If the model suggests fields but misses methods such as `user.DisplayName()`, try `"openInline.goMethodSignatures": true` in User Settings. Leave **Definitions** on. OpenInline can add up to four exported methods with no arguments and a simple return type to a struct excerpt. Only the signatures are added. Smaller files already fit in the prompt in full.

The option defaults to off. It scans the first 65,536 UTF-16 units of the same related file for single-line, gofmt-style declarations. Methods in other files, generic receivers and methods returning multiple values fall outside this check. The signatures use at most 512 bytes within the existing 3072-byte excerpt limit.

For methods that take arguments or return multiple values, try `"openInline.goRelatedTypes": true`. This experimental option uses the same files and scan limits. It can also include one related struct or interface from the same file.

- At `order.` or `order.F`, OpenInline ranks methods using the typed prefix and names in nearby code. A recent call can move a method up the list without excluding other names.
- At `order.Fi`, only methods starting with `Fi` qualify for added signatures. Both `Find` and `Filter` can appear. If the text you typed matches a complete method name, it gets the first slot ahead of longer matches. For example, `number.Set` favors `Set` over `SetInt`. Matching is case-sensitive.
- If no method matches, OpenInline keeps the original type excerpt. The rule applies to added signatures only. [See how this affected Go suggestions](../performance/reuse.md#go-related-types).

**Go Related Types** requires **Definitions**. If you enable both Go options, the ranked list replaces the getter list. The four signatures and any related declaration share the same 3,072-byte excerpt budget. A related declaration can use at most 1,024 bytes. The scan can miss multiline signatures, generic receivers and nested declarations. [See what leaves the editor](../PRIVACY.md#which-files-can-contribute-code).

To keep requests to the current file and skip generated and private directories entirely, use workspace-relative globs.

```json
{
  "openInline.definitions": false,
  "openInline.additionalDefinitions": false,
  "openInline.exclude": ["**/generated/**", "**/private/**"]
}
```

## Commands

Search for **OpenInline** in the Command Palette. Use the IDs when assigning keyboard shortcuts.

| Command | ID | Use it to |
| --- | --- | --- |
| Guided Setup… | `openInline.guidedSetup` | [Review optional settings](#guided-setup) before saving |
| Quick Settings | `openInline.quickSettings` | Open the [status bar menu](#quick-settings) |
| Tune Language Settings… | `openInline.tuneLanguage` | [Adjust generation for the active language](#tune-generation-by-language) |
| Open Settings | `openInline.settings` | Inspect user preferences |
| Select Model | `openInline.selectModel` | Choose the default for languages without an override |
| Complete with Another Model… | `openInline.completeWithAnotherModel` | [Try a different model once](#compare-two-models) |
| Switch to Previous Model | `openInline.switchToPreviousModel` | [Switch between your last two models](#compare-two-models) |
| Set or Clear API Key | `openInline.setKey` | Manage the selected endpoint’s key |
| Migrate Deprecated Settings | `openInline.migrateDeprecatedSettings` | [Move a legacy Markdown selection](#migrating-a-markdown-selection) into the language map |
| Show Last Completion Details | `openInline.lastCompletion` | Explain the [latest completion attempt](../troubleshooting/index.md#inspect-the-last-completion) without contacting the server |
| Run Diagnostics | `openInline.diagnostics` | Explain settings, active-file eligibility and model discovery in the Output panel |
| Check Connection | `openInline.check` | Check the configured model IDs without sending file contents |
| Toggle Autocomplete | `openInline.toggle` | Enable or disable suggestions |
| Complete with Instructions | `openInline.completeWithInstructions` | [Guide one suggestion](#complete-with-instructions) in any built-in language |
| Trigger Completion | `openInline.trigger` | Invoke inline suggestions immediately |
| Show Performance Dashboard | `openInline.stats` | Inspect [session metrics](../performance/measure.md) and [recent attempts](../performance/measure.md#recent-activity) |
| Sort Performance Dashboard… | `openInline.sortStats` | Reorder the model and language cards |
| Reset Session Statistics… | `openInline.resetStats` | Clear counters and activity without disabling metrics |
| Export Anonymous Statistics… | `openInline.exportStats` | Save a [JSON report](../performance/measure.md#manage-session-statistics) without model or language names |

## Keyboard shortcuts

In **Preferences: Open Keyboard Shortcuts (JSON)**, add the entries you want to your existing array. In a Go editor, ++alt+shift+enter++ requests a suggestion and ++alt+shift+i++ toggles autocomplete globally. Use ++alt+shift+g++ for instructions in Go or Markdown and ++alt+shift+m++ to switch models. Change any shortcut that conflicts with an existing binding.

```json
[
  {
    "key": "alt+shift+enter",
    "command": "openInline.trigger",
    "when": "editorTextFocus && editorLangId == go"
  },
  {
    "key": "alt+shift+g",
    "command": "openInline.completeWithInstructions",
    "when": "editorTextFocus && (editorLangId == go || editorLangId == markdown)"
  },
  {
    "key": "alt+shift+m",
    "command": "openInline.switchToPreviousModel",
    "when": "editorTextFocus"
  },
  {
    "key": "alt+shift+i",
    "command": "openInline.toggle",
    "when": "editorTextFocus && editorLangId == go"
  }
]
```

See the [settings reference](reference.md) for defaults, ranges and presets.
