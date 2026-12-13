# Configure suggestions

Run **OpenInline: Open Settings** or paste the keys you need into **Preferences: Open User Settings (JSON)**. OpenInline ignores workspace overrides for `openInline.*`.

## Quick settings

Click **OpenInline** in the status bar or run **OpenInline: Quick Settings**. Changes take effect immediately. The menu stays open while you toggle switches. Press ++esc++ to close the menu.

- **Autocomplete** pauses or resumes all suggestions without changing your language choices.
- **Code** controls Go and any additional programming languages you enabled. For writing only, turn off **Code** and turn on **Markdown**.
- **Suggest while typing** switches between automatic and manual requests.
- **Default model** applies to languages without an override. Choose **Model for go** in a Go file or **Markdown model** for writing. See [how overrides work](#choose-a-model-by-language).
- **Request timeout** sets the generation limit for all models. The default is 3,000 ms. Faster suggestions appear as soon as they finish. If a larger model times out, [try a longer limit](../troubleshooting/index.md#no-suggestions-after-switching-models).

Opening the menu does not query the server. Choose a model entry to request the server’s model list. Use **Run diagnostics** to [troubleshoot missing suggestions](../troubleshooting/index.md).

## Choose a model by language

Open a supported code file and choose **Model for** followed by its VS Code language ID in Quick Settings. Select **Use default model** to remove that override. You can also edit the map directly in User Settings.

For example, if your server lists these IDs, use a Go adapter for Go, a writing adapter for Markdown and the base model for other enabled languages.

```json
{
  "openInline.model": "coder",
  "openInline.markdown": true,
  "openInline.languageModels": {
    "go": "coder:go",
    "markdown": "coder:md"
  }
}
```

Replace the example IDs with IDs from your server. OpenInline sends the selected ID unchanged. Your server handles loading models and any adapters. All selections share the endpoint, API mode, credentials and FIM template.

OpenInline looks up the exact language ID. For example, `typescriptreact` (TSX) and `typescript` are separate entries. A mapping never enables a [disabled language](#languages-and-file-types). If an entry is missing, Markdown uses `openInline.markdownModel` when set. Otherwise OpenInline uses `openInline.model`. You can leave the default blank to limit suggestions to languages with a selection.

**Markdown model** edits the map entry if present. Removing that entry restores your previous Markdown setting. If an ID is unavailable, OpenInline reports the error without retrying on another model.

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

In a saved Go or Markdown file, place one cursor at the gap. Choose **OpenInline: Complete with Instructions** from the Command Palette or click **OpenInline** in the status bar. Describe the next suggestion in one line and press ++enter++. Use ++tab++ to accept it or ++esc++ to dismiss it.

For example, at `return strings.▏(s, value)`, try `Check whether s ends with value`. A model may suggest `HasSuffix`. The instruction stays out of the file. It applies once, even if you dismiss the suggestion.

On an indented blank line after a Go block, the Qwen FIM template places your instruction beside the cursor in the prompt. When extending a series of checks, name the missing condition and its outcome, such as `Return 5 for tile 4`.

### Project guidance

Save `.openinline.json` at the root of your VS Code workspace folder to share conventions for **Complete with Instructions**. Ordinary autocomplete and **Trigger Completion** ignore this file. Start with one short rule per language and omit sections you don’t need. VS Code suggests the available fields as you type.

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
  "go": {
    "convention": "Store event timestamps in UTC."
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

Keep `openInline.multiline` on `auto` for suggestions that can span several statements. Python stops after a complete indented return line in `auto` mode and preserves continued expressions. If a Go completion often adds an unwanted second statement, try `adaptive`.

```json
{
  "openInline.multiline": "adaptive"
}
```

In the [Go sample](../getting-started/index.md#4-fill-a-gap), `adaptive` can stop after `return a + b` even if the model continues on the next line. Blank lines, unfinished expressions and other programming languages use the automatic rules. See [how often each mode matched the reference](../performance/results.md#go-stopping-modes).

For code, choose `singleLine` to stop at the first line break. Choose `multiline` to allow longer suggestions. Token limits and safeguards against repeated code still apply.

## Languages and file types

| VS Code language | Eligible extensions | Context |
| --- | --- | --- |
| Go (default) | `.go` | Current file and optional Go declarations |
| [Markdown](#markdown) | `.md`, `.markdown`, `.mkd`, `.mkdn`, `.mdwn`, `.mdown`, `.markdn`, `.mdtxt`, `.mdtext` | Current file |
| TypeScript, TSX | `.ts`, `.cts`, `.mts`, `.tsx` | Current file |
| JavaScript (including Node.js), JSX | `.js`, `.cjs`, `.mjs`, `.jsx` | Current file |
| Python | `.py`, `.pyi`, `.pyw` | Current file |
| Java | `.java` | Current file |
| Extra language IDs | Named file types with generic rules | Current file |

Set `openInline.additionalLanguages` to `true` to enable the [additional programming languages](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/languages/README.md). To add others, list their VS Code language IDs in `openInline.genericLanguages`. This example also enables Rust and Ruby.

```json
{
  "openInline.additionalLanguages": true,
  "openInline.genericLanguages": ["rust", "ruby"]
}
```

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

Markdown suggestions stay on one line and normally stop after one sentence. OpenInline recognizes common abbreviations such as `Dr.` and `e.g.`, numbered list markers and periods inside fenced code. It can withhold a suggestion if the model repeats a phrase or command flags.

The default limit is 24 tokens per suggestion. If longer examples get cut off, try 48. You can set `openInline.markdownMaxTokens` from 1 to 1,024. Increasing the limit does not turn off sentence or line stops. Code settings `openInline.maxTokens` and `openInline.multiline` are independent.

Only text around the cursor in the current document is sent. [Exclude private notes](../PRIVACY.md#which-files-can-contribute-code) before enabling it. OpenInline filters some new URLs, mentions and data rows. Check names, numbers and links before accepting a suggestion.

### Use a different model for writing

Markdown uses `openInline.model` by default. If you often write notes or reports and your server can keep two models loaded, try Qwen2.5-Coder 7B 4-bit for Markdown. The example uses the unadapted 1.5B base for code. For [OpenInline Go FIM](../providers/omlx.md#choose-a-checkpoint), replace `openInline.model` with the ID of your Go model. [Download the models for oMLX](../providers/omlx.md#optional-alternatives) and use the IDs your server reports.

```json
{
  "openInline.model": "Qwen2.5-Coder-1.5B-8bit",
  "openInline.markdown": true,
  "openInline.markdownModel": "Qwen2.5-Coder-7B-4bit",
  "openInline.markdownMaxTokens": 24,
  "openInline.warmUpModel": true
}
```

Both models share the endpoint, credentials, context settings and API mode. In FIM mode they also share a template. Run **OpenInline: Check Connection** to verify that the server lists both IDs. To restore the default for Markdown, clear `openInline.markdownModel` and remove any `markdown` entry in `openInline.languageModels`.

Warm-up is optional and off by default. This example enables it so the server can load each model when you first open a file that uses it. In our [switching test](../performance/markdown.md#switching-between-go-and-markdown), oMLX peaked at 7.73 GB with both models loaded.

## Go context across files

When you type `user.`, OpenInline can ask a Go language provider such as `gopls` for the receiver or type definition. A visible sibling declaration can help if lookup fails. It considers up to two related files in the same workspace folder. While you type or correct a member name, OpenInline can reuse the definition location for up to 15 seconds. It reads the declaration again before sending it. Selecting an item in VS Code’s suggestion list skips the lookup.

To keep requests to the current file and skip generated and private directories entirely, use workspace-relative globs.

```json
{
  "openInline.definitions": false,
  "openInline.exclude": ["**/generated/**", "**/private/**"]
}
```

## Commands

Search for **OpenInline** in the Command Palette. Use the IDs when assigning keyboard shortcuts.

| Command | ID | Use it to |
| --- | --- | --- |
| Quick Settings | `openInline.quickSettings` | Open the [status bar menu](#quick-settings) |
| Open Settings | `openInline.settings` | Inspect user preferences |
| Select Model | `openInline.selectModel` | Choose the default model for code and Markdown |
| Set or Clear API Key | `openInline.setKey` | Manage the selected endpoint’s key |
| Run Diagnostics | `openInline.diagnostics` | Explain settings, active-file eligibility and model discovery in the Output panel |
| Check Connection | `openInline.check` | Check the configured model IDs without sending file contents |
| Toggle Autocomplete | `openInline.toggle` | Enable or disable suggestions |
| Complete with Instructions | `openInline.completeWithInstructions` | [Guide one suggestion](#complete-with-instructions) in Go or Markdown |
| Trigger Completion | `openInline.trigger` | Invoke inline suggestions immediately |
| Show Performance Dashboard | `openInline.stats` | Inspect [session metrics](../performance/index.md) |

## Keyboard shortcuts

In **Preferences: Open Keyboard Shortcuts (JSON)**, add the entries you want to your existing array. In a Go editor, ++alt+shift+enter++ requests a suggestion and ++alt+shift+i++ toggles autocomplete globally. Use ++alt+shift+g++ for instructions in Go or Markdown. Change any shortcut that conflicts with an existing binding.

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
    "key": "alt+shift+i",
    "command": "openInline.toggle",
    "when": "editorTextFocus && editorLangId == go"
  }
]
```

See the [settings reference](reference.md) for defaults, ranges and presets.
