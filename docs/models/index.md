# Models and fill-in-the-middle

A fill-in-the-middle (FIM) model learns to insert code between two pieces of text. A chat model may answer the same prompt with an explanation, a Markdown fence or a second copy of the function. Check the model card for FIM training and the exact marker sequence.

## What the model sees

For a cursor after `+`, the useful answer may be just a space and `b`. The closing brace is already in the file.

| Part | Example | Purpose |
| --- | --- | --- |
| Prefix | `func Sum(a, b int) int {` followed by `return a +` | Defines the available names and unfinished expression |
| Suffix | The following newline and `}` | Shows where the insertion should stop |
| Middle | ` b` | The text to insert |

OpenInline puts both sides in a single prompt. It can omit indentation on an otherwise blank line and restore spacing when processing the answer. The server should pass through raw markers.

## Match the template

| `openInline.template` | Marker order | Related Go declarations |
| --- | --- | --- |
| `qwen` | `<|fim_prefix|>` → `<|fim_suffix|>` → `<|fim_middle|>` | File separators with sanitized basenames |
| `starcoder` | `<fim_prefix>` → `<fim_suffix>` → `<fim_middle>` | Comments after `<fim_prefix>` and before the current file’s code |
| `custom` | Determined by `customTemplate` | Comments only when requested |

The [llama.cpp](../providers/llama-cpp.md) and [oMLX](../providers/omlx.md) examples use Qwen2.5-Coder 3B **Base**. Check the model card before substituting an instruction-tuned variant. It may expect a chat prompt.

## Custom templates

Set `{{prefix}}` and `{{suffix}}` exactly once each. Use `{{context}}` at most once. Omitting it skips definition lookup. Other double-brace placeholders are invalid. The template is limited to 4,096 UTF-16 code units. This example reproduces the StarCoder layout.

```json
{
  "openInline.template": "custom",
  "openInline.customTemplate": "<fim_prefix>{{context}}{{prefix}}<fim_suffix>{{suffix}}<fim_middle>"
}
```

## Size and precision

Model size describes the number of parameters. Quantization stores weights at reduced precision. Both affect how much memory a server needs, alongside context and runtime overhead. A smaller download can still produce slower or less useful completions on a particular backend. Compare [published results](../performance/results.md) for a single model family, then check actual suggestions in your own editor.
