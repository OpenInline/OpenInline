# Models and fill-in-the-middle

For the default local setup, choose a model trained for fill-in-the-middle (FIM). It reads both sides of the cursor and supplies the missing text. To use an instruction-following model, choose [Responses API mode](../providers/responses.md#responses-api-mode) or [Anthropic Messages](../providers/anthropic.md).

## Choose a model

A **base model** is a pretrained model that hasn’t been tuned to follow instructions. Some base models support FIM, and so do some instruction-tuned models. Check the model card for the exact variant you plan to run.

[Choose a model by language](../performance/index.md#choose-a-model) and check [memory requirements](../providers/index.md#how-much-memory-do-i-need). For a single general-purpose model, try Qwen2.5-Coder 1.5B Base in [MLX 8-bit](../providers/omlx.md#optional-alternatives) or [GGUF Q8_0](../providers/llama-cpp.md).

On Apple silicon, we recommend [oMLX 0.8.8 or later with LoRA profiles](../providers/omlx.md#language-profiles) to switch specialties without reloading the base. For a single language, a standalone fused model already includes the tuning. Never apply the adapter a second time.

| Task | Compare results | Download and serve |
| --- | --- | --- |
| Go | [Go FIM](../performance/go-fim.md) | [oMLX](../providers/omlx.md#prepare-the-model-directory) · [llama.cpp](../providers/llama-cpp.md#go-fim) |
| Java | [Java FIM](../performance/java-fim.md) | [oMLX](../providers/omlx.md#java-fim) · [llama.cpp](../providers/llama-cpp.md#java-fim) |
| Rust | [Rust FIM](../performance/rust-fim.md) | [oMLX](../providers/omlx.md#rust-fim) · [llama.cpp](../providers/llama-cpp.md#rust-fim) |
| TypeScript and TSX | [TypeScript FIM](../performance/typescript-fim.md) | [oMLX](../providers/omlx.md#typescript-fim) · [LoRA](../providers/omlx.md#typescript-adapters) |
| English writing | [Markdown FIM](../performance/markdown.md) | [oMLX](../providers/omlx.md#markdown-fim-15b) · [llama.cpp](../providers/llama-cpp.md#markdown-fim-15b) |

[Assign a specialist to one language](../configuration/models.md) to keep the default model for everything else. All of these Qwen-based models use the `qwen` template. Check factual claims in writing suggestions before accepting.

For [IBM Granite 3B Code Base](https://huggingface.co/mlx-community/granite-3b-code-base-8bit), select `starcoder` and consider `openInline.context` set to `compact`. The default preset exceeded the model’s 2,048-token window on [three editor cases](../performance/results.md#in-vs-code).

## Model licenses

OpenInline’s MIT license covers the extension. Model weights have separate terms, even when you run them locally. Check the exact checkpoint and your employer’s policy before using it with work code.

| Model | License | OpenInline template |
| --- | --- | --- |
| OpenInline Go FIM 1.5B | Apache 2.0 · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit/blob/v0.4.0/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA/blob/v0.4.0/LICENSE) | `qwen` |
| OpenInline Go FIM 7B | Apache 2.0 · [MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-4bit/blob/v0.3.0/LICENSE) · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-8bit/blob/v0.3.0/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-LoRA/blob/v0.3.0/LICENSE) | `qwen` |
| OpenInline Java FIM 1.5B | Apache 2.0 · [MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Java-FIM-MLX-4bit/blob/v0.2.0/LICENSE) · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Java-FIM-MLX-8bit/blob/v0.2.0/LICENSE) · [GGUF](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Java-FIM-GGUF/blob/v0.2.0/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Java-FIM-LoRA/blob/v0.2.0/LICENSE) | `qwen` |
| OpenInline Java FIM 7B | Apache 2.0 · [MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-MLX-4bit/blob/v0.2.0/LICENSE) · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-MLX-8bit/blob/v0.2.0/LICENSE) · [GGUF](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-GGUF/blob/v0.2.0/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-LoRA/blob/v0.2.0/LICENSE) | `qwen` |
| OpenInline Rust FIM 1.5B | Apache 2.0 · [MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Rust-FIM-MLX-4bit/blob/v0.1.0/LICENSE) · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Rust-FIM-MLX-8bit/blob/v0.1.0/LICENSE) · [GGUF](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Rust-FIM-GGUF/blob/v0.1.0/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Rust-FIM-LoRA/blob/v0.1.0/LICENSE) | `qwen` |
| OpenInline Rust FIM 7B | Apache 2.0 · [MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Rust-FIM-MLX-4bit/blob/v0.1.0/LICENSE) · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Rust-FIM-MLX-8bit/blob/v0.1.0/LICENSE) · [GGUF](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Rust-FIM-GGUF/blob/v0.1.0/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Rust-FIM-LoRA/blob/v0.1.0/LICENSE) | `qwen` |
| OpenInline TypeScript FIM 1.5B | Apache 2.0 · [MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-TypeScript-FIM-MLX-4bit/blob/v0.1.0/LICENSE) · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-TypeScript-FIM-MLX-8bit/blob/v0.1.0/LICENSE) · [GGUF](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-TypeScript-FIM-GGUF/blob/v0.1.0/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-TypeScript-FIM-LoRA/blob/v0.1.0/LICENSE) | `qwen` |
| OpenInline TypeScript FIM 7B | Apache 2.0 · [MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-TypeScript-FIM-MLX-4bit/blob/v0.1.0/LICENSE) · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-TypeScript-FIM-MLX-8bit/blob/v0.1.0/LICENSE) · [GGUF](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-TypeScript-FIM-GGUF/blob/v0.1.0/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-TypeScript-FIM-LoRA/blob/v0.1.0/LICENSE) | `qwen` |
| OpenInline Markdown FIM 1.5B | Apache 2.0 · [MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-4bit/blob/v0.2.0/LICENSE) · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-8bit/blob/v0.2.0/LICENSE) · [GGUF](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-GGUF/blob/v0.2.0/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-LoRA/blob/v0.2.0/LICENSE) | `qwen` |
| OpenInline Markdown FIM 7B | Apache 2.0 · [MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-MLX-4bit/blob/v0.2.0/LICENSE) · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-MLX-8bit/blob/v0.2.0/LICENSE) · [GGUF](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-GGUF/blob/v0.2.0/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-LoRA/blob/v0.2.0/LICENSE) | `qwen` |
| Qwen2.5-Coder 1.5B | [Apache 2.0](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B/blob/main/LICENSE) | `qwen` |
| Qwen2.5-Coder 7B | [Apache 2.0](https://huggingface.co/Qwen/Qwen2.5-Coder-7B/blob/main/LICENSE) | `qwen` |
| Qwen2.5-Coder 14B | [Apache 2.0](https://huggingface.co/Qwen/Qwen2.5-Coder-14B/blob/main/LICENSE) | `qwen` |
| IBM Granite 3B Code | [Apache 2.0](https://huggingface.co/ibm-granite/granite-3b-code-base) | `starcoder` |
| Qwen2.5-Coder 3B | [Qwen Research](https://huggingface.co/Qwen/Qwen2.5-Coder-3B/blob/main/LICENSE) | `qwen` |

[Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) permits commercial use subject to its terms. **Qwen2.5-Coder 3B** is restricted to non-commercial research and evaluation under its public license. Commercial use requires a separate license from Alibaba Cloud. Quantizing the weights does not remove that restriction.

## What the model sees

For a cursor after `+`, the useful answer may be just a space and `b`. The closing brace is already in the file.

| Part | Example | Purpose |
| --- | --- | --- |
| Prefix | `func Sum(a, b int) int {` followed by `return a +` | Defines the available names and unfinished expression |
| Suffix | The following newline and `}` | Shows where the insertion should stop |
| Middle | ` b` | The text to insert |

OpenInline puts both sides in a single prompt. It can omit indentation on an otherwise blank line and restore spacing when processing the answer. The server should pass through raw markers.

## Match the template

| `openInline.template` | Marker order | Related declarations |
| --- | --- | --- |
| `qwen` | `<|fim_prefix|>` → `<|fim_suffix|>` → `<|fim_middle|>` | File separators with sanitized basenames |
| `starcoder` | `<fim_prefix>` → `<fim_suffix>` → `<fim_middle>` | Comments after `<fim_prefix>` and before the current file’s code |
| `custom` | Determined by `customTemplate` | Comments only when requested |

Match the markers and their order to the model card. Configure your [server](../providers/compatible.md#api-contract) to pass the prompt through unchanged. If the server wraps the prompt in a chat template, the model may explain the code or wrap it in a Markdown code block.

## Custom templates

Set `{{prefix}}` and `{{suffix}}` exactly once each. Use `{{context}}` at most once. Omitting it skips definition lookup. Other double-brace placeholders are invalid. The template is limited to 4,096 UTF-16 code units. This example reproduces the StarCoder layout.

```json
{
  "openInline.template": "custom",
  "openInline.customTemplate": "<fim_prefix>{{context}}{{prefix}}<fim_suffix>{{suffix}}<fim_middle>"
}
```

## Size and precision

Model size describes the number of parameters. Quantization stores weights at reduced precision. Both affect how much memory a server needs, alongside context and runtime overhead. A smaller download can still produce slower or less useful completions on a particular backend. Compare [Go FIM results](../performance/go-fim.md) or [earlier base models](../performance/results.md#go-correctness-and-latency), then check actual suggestions in your own editor.
