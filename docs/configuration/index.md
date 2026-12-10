# Configure suggestions

Run **OpenInline: Open Settings** or paste the keys you need into **Preferences: Open User Settings (JSON)**. OpenInline ignores workspace overrides for `openInline.*`.

## Automatic or manual

By default, OpenInline requests suggestions while you type. For explicit requests only, keep the provider enabled and turn off automatic triggering.

```json
{
  "openInline.enabled": true,
  "openInline.autoTrigger": false,
  "openInline.warmUpModel": false
}
```

**OpenInline: Trigger Completion** invokes VS Code’s inline providers, so another extension may also respond. **OpenInline: Toggle Autocomplete** or a click on the status bar changes `enabled` globally. Disabling suggestions also prevents model warm-up. Manual mode alone still permits optional warm-up.

## When to stop a suggestion

Keep `openInline.multiline` on `auto` for suggestions that can span several statements. If a Go completion often adds an unwanted second statement, try `adaptive` in OpenInline 0.2.0.

```json
{
  "openInline.multiline": "adaptive"
}
```

In the [Go sample](../getting-started/index.md#4-fill-a-gap), `adaptive` can stop after `return a + b` even if the model continues on the next line. Blank lines, unfinished expressions and other languages use the automatic rules. See [how often each mode matched the reference](../performance/results.md#go-stopping-modes).

Choose `singleLine` to stop at the first line break in any language. Choose `multiline` to allow longer suggestions. Token limits and safeguards against repeated code still apply.

## Languages and file types

| VS Code language | Eligible extensions | Context |
| --- | --- | --- |
| Go (default) | `.go` | Current file and optional Go declarations |
| TypeScript, TSX | `.ts`, `.cts`, `.mts`, `.tsx` | Current file |
| JavaScript (including Node.js), JSX | `.js`, `.cjs`, `.mjs`, `.jsx` | Current file |
| Python | `.py`, `.pyi`, `.pyw` | Current file |
| Java | `.java` | Current file |
| Extra language IDs | Named file types with generic rules | Current file |

Set `openInline.additionalLanguages` to `true` to enable the [built-in languages](https://github.com/nick-rose-gh/OpenInline/blob/main/benchmarks/languages/README.md). To add others, list their VS Code language IDs in `openInline.genericLanguages`. This example also enables Rust and Ruby.

```json
{
  "openInline.additionalLanguages": true,
  "openInline.genericLanguages": ["rust", "ruby"]
}
```

A file’s language mode must match its type. JSX and TSX use `javascriptreact` and `typescriptreact`. Generic mode rejects extensionless files and the extensions `.go`, `.env`, `.pem`, `.key`, `.p12` and `.pfx`. Review [file exclusions](../PRIVACY.md#which-files-can-contribute-code) before broadening coverage.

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
| Open Settings | `openInline.settings` | Inspect user preferences |
| Select Model | `openInline.selectModel` | Save a model from the server list |
| Set or Clear API Key | `openInline.setKey` | Manage the selected endpoint’s key |
| Check Connection | `openInline.check` | Check model discovery without sending code |
| Toggle Autocomplete | `openInline.toggle` | Enable or disable suggestions |
| Trigger Completion | `openInline.trigger` | Invoke inline suggestions immediately |
| Show Performance Dashboard | `openInline.stats` | Inspect [session metrics](../performance/index.md) |

## Keyboard shortcuts

In **Preferences: Open Keyboard Shortcuts (JSON)**, add either or both entries to your existing array. In a Go editor, ++alt+shift+enter++ requests a suggestion and ++alt+shift+i++ toggles autocomplete globally. Change any shortcut that conflicts with an existing binding.

```json
[
  {
    "key": "alt+shift+enter",
    "command": "openInline.trigger",
    "when": "editorTextFocus && editorLangId == go"
  },
  {
    "key": "alt+shift+i",
    "command": "openInline.toggle",
    "when": "editorTextFocus && editorLangId == go"
  }
]
```

See the [settings reference](reference.md) for defaults, ranges and presets.
