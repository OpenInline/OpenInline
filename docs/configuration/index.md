# Configure suggestions

Run **OpenInline: Open Settings** or merge examples into **Preferences: Open User Settings (JSON)**. OpenInline reads its machine-scoped settings from user values and defaults. Workspace overrides for `openInline.*` are ignored.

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

## Languages and file types

| VS Code language | Eligible extensions | Context |
| --- | --- | --- |
| Go (default) | `.go` | Current file and optional Go declarations |
| TypeScript, TSX | `.ts`, `.cts`, `.mts`, `.tsx` | Current file |
| JavaScript, JSX | `.js`, `.cjs`, `.mjs`, `.jsx` | Current file |
| Python | `.py`, `.pyi`, `.pyw` | Current file |
| Java | `.java` | Current file |
| Extra language IDs | Named file types with generic rules | Current file |

Enable all built-in additional languages and optionally list literal VS Code language IDs. This example also enables Rust and Ruby. Omitting `genericLanguages` keeps the built-in languages only on a fresh install.

```json
{
  "openInline.additionalLanguages": true,
  "openInline.genericLanguages": ["rust", "ruby"]
}
```

A file’s language mode must match its type. JSX and TSX use `javascriptreact` and `typescriptreact`. Generic mode rejects extensionless files and the extensions `.go`, `.env`, `.pem`, `.key`, `.p12` and `.pfx`. Review [file exclusions](../PRIVACY.md#which-files-can-contribute-code) before broadening coverage.

## Go context across files

When you type `user.`, OpenInline can ask a Go language provider such as `gopls` for the receiver or type definition. A visible sibling declaration can help if lookup fails. It considers up to two related files in the same workspace folder. A selected completion from VS Code’s suggestion list skips this lookup.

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

See the [settings reference](reference.md) for defaults, ranges and presets.
