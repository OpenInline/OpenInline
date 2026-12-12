# Models and fill-in-the-middle

For the default local setup, choose a model trained for fill-in-the-middle (FIM). It reads both sides of the cursor and supplies the missing text. To use an instruction-following model, choose [Responses API mode](../providers/compatible.md#responses-api-mode).

## Choose a model

A **base model** is a pretrained model that hasn’t been tuned to follow instructions. Some base models support FIM, and so do some instruction-tuned models. Check the model card for the exact variant you plan to run.

For Go on Apple silicon, start with [OpenInline Go FIM 1.5B, MLX 8-bit](../providers/omlx.md). This fine-tune of Qwen2.5-Coder 1.5B Base includes the Go adapter in the weights. If you already run the community 8-bit base, you can [attach the adapter separately](../providers/omlx.md#use-the-lora-with-an-existing-base). [Compare the two formats](../performance/go-fim.md).

For llama.cpp, start with [Qwen2.5-Coder 1.5B Base in Q8_0 GGUF](../providers/llama-cpp.md). For a single model covering several languages and Markdown, the unadapted base is also available in [MLX 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit). All of these models use the default `qwen` template.

If you can wait longer for a suggestion, our [earlier comparison of eight checkpoints](../performance/results.md#go-correctness-and-latency) includes Qwen2.5-Coder 7B and 14B Base. They passed 56 and 63 of 107 Go gaps with median completion times of 271 and 456 ms.

For [IBM Granite 3B Code Base](https://huggingface.co/mlx-community/granite-3b-code-base-8bit), select `starcoder` and consider `openInline.context` set to `compact`. The default preset exceeded the model’s 2,048-token window on [three editor cases](../performance/results.md#in-vs-code).

## Model licenses

OpenInline’s MIT license covers the extension. Model weights have separate terms, even when you run them locally. Check the exact checkpoint and your employer’s policy before using it with work code.

| Model | License | OpenInline template |
| --- | --- | --- |
| OpenInline Go FIM 1.5B | Apache 2.0 · [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit/blob/main/LICENSE) · [LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA/blob/main/LICENSE) | `qwen` |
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

| `openInline.template` | Marker order | Related Go declarations |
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

Model size describes the number of parameters. Quantization stores weights at reduced precision. Both affect how much memory a server needs, alongside context and runtime overhead. A smaller download can still produce slower or less useful completions on a particular backend. Compare [published Go results](../performance/results.md), then check actual suggestions in your own editor.
