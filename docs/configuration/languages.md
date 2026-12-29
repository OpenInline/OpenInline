# Languages and file types

OpenInline starts with Go. To change which files receive suggestions, click **OpenInline** in the status bar or open **OpenInline: Quick Settings** from the Command Palette.

- **Go** needs **Autocomplete** and **Code**.
- **Markdown** needs **Autocomplete** and **Markdown**. It works with **Code** off.
- **Other programming languages** need **Autocomplete**, **Code** and **Additional Languages**. Turn on **Code** in Quick Settings first. Then enable **Additional Languages** in [Guided Setup](index.md#guided-setup) or User Settings.

[Assigning a model](models.md#choose-a-model-by-language) doesn’t enable a language. Save the file in a trusted workspace and check the language mode in VS Code.

| VS Code language | Eligible extensions | Context |
| --- | --- | --- |
| Go (default) | `.go` | Current file and optional Go declarations |
| [Markdown](#markdown) | `.md`, `.markdown`, `.mkd`, `.mkdn`, `.mdwn`, `.mdown`, `.markdn`, `.mdtxt`, `.mdtext` | Current file |
| [TypeScript, TSX](../performance/typescript-fim.md) | `.ts`, `.cts`, `.mts`, `.tsx` | Current file and [optional definitions](context.md#definitions-for-additional-languages) |
| JavaScript (including Node.js), JSX | `.js`, `.cjs`, `.mjs`, `.jsx` | Current file and [optional definitions](context.md#definitions-for-additional-languages) |
| Python | `.py`, `.pyi`, `.pyw` | Current file and [optional definitions](context.md#definitions-for-additional-languages) |
| Java | `.java` | Current file and [optional definitions](context.md#definitions-for-additional-languages) |
| Rust | `.rs` outside `target` directories | Current file and [optional definitions](context.md#definitions-for-additional-languages) |
| Extra language IDs | Named file types with generic rules | Current file |

## Extra language IDs

Use `openInline.genericLanguages` for extra VS Code language IDs. This example adds Ruby to the group.

```json
{
  "openInline.additionalLanguages": true,
  "openInline.genericLanguages": ["ruby"]
}
```

Ruby now uses generic rules. Built-in languages keep their own [stopping rules](behavior.md#when-to-stop-a-suggestion).

[Run Diagnostics](../troubleshooting/index.md) flags redundant entries such as `rust` or `python` in `openInline.genericLanguages`. Removing those entries preserves language support. The check leaves your settings untouched.

A file’s language mode must match its type. JSX and TSX use `javascriptreact` and `typescriptreact`. Generic mode rejects extensionless files, Markdown file extensions and the extensions `.go`, `.env`, `.pem`, `.key`, `.p12` and `.pfx`. Review [file exclusions](../PRIVACY.md#which-files-can-contribute-code) before broadening coverage.

## Use a Java model

Enable **Code** and **Additional Languages**. Serve [Java FIM on oMLX](../providers/omlx.md#java-fim) or [llama.cpp](../providers/llama-cpp.md#java-fim) and choose **Model for java** from Quick Settings with a Java file open. The model works with current-file context. Cross-file definitions are optional.

## Use a Rust model

1. Serve [Rust FIM on oMLX](../providers/omlx.md#rust-fim) or [llama.cpp](../providers/llama-cpp.md#rust-fim). Use the `qwen` template.
2. Enable **Autocomplete**, **Code** and **Additional Languages**. Open a saved `.rs` file outside `target` in a trusted workspace.
3. Click **OpenInline** in the status bar, choose **Model for rust** and select the model ID from your server. Your default still applies to other languages without an override.

In this example, delete `b` after the plus sign and pause. Check that the suggestion leaves the closing brace in place.

```rust
fn sum(a: i32, b: i32) -> i32 { a + b }
```

Cross-file definitions are optional. [Compare the Rust models](../performance/rust-fim.md).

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

The default limit is 24 tokens per suggestion. A language-specific `maxTokens` value takes precedence. If longer examples get cut off, try 48. You can set `openInline.markdownMaxTokens` from 1 to 1,024 or [override the limit by language](models.md#tune-generation-by-language). Increasing the limit does not turn off sentence or line stops. Code settings `openInline.maxTokens` and `openInline.multiline` are independent.

OpenInline checks earlier lines locally for an opening code fence. This keeps sentence stops out of long code blocks without sending more text to the model.

Ordinary Markdown suggestions use the current document only. [Complete with Instructions](guidance.md#project-guidance) can also send your instruction, the project convention and an example. [Exclude private notes](../PRIVACY.md#which-files-can-contribute-code) before enabling it. OpenInline filters some new URLs, mentions and data rows. Check names, numbers and links before accepting a suggestion.

### Use a different model for writing

Download [Markdown FIM 1.5B](../providers/omlx.md#markdown-fim-15b) or [7B](../providers/omlx.md#markdown-fim-7b) alongside your coding model. In **OpenInline: Quick Settings**, turn on **Markdown** and choose the server’s ID under **Markdown model**. Leave **Default model** as it is. Keep the 24-token limit and [check facts and numbers](../performance/markdown.md#when-should-the-model-stay-silent) before accepting.

To use the smaller model from User Settings, add the following entries. Keep any other language IDs you already have in `openInline.languageModels`.

```json
{
  "openInline.markdown": true,
  "openInline.languageModels": {
    "markdown": "Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-8bit"
  }
}
```

To switch back, choose your previous model or **Use default model**. If you still have a [legacy Markdown selection](../troubleshooting/index.md#migrating-a-markdown-selection), the picker offers **Use saved Markdown model** instead. Reset once more to use the default.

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

If you already use a [Go override](models.md#choose-a-model-by-language), add `markdown` alongside `go` in the same object. Changing the model leaves the token limit unchanged.

Warm-up is optional and off by default. This example enables it so the server can load each model when you first open a file that uses it. In our [switching test](../performance/markdown.md#switching-between-go-and-markdown), oMLX peaked at 7.73 GB with both models loaded.
