# Choose a server

Choose one server and set its API base URL in VS Code. You can [select a different model for each language](../configuration/models.md#choose-a-model-by-language) on that server. All selections share the endpoint, API key and API mode. FIM models also share a template.

| Setup | Model format in the example | API base |
| --- | --- | --- |
| [llama.cpp](llama-cpp.md) | GGUF file | `http://127.0.0.1:8080/v1` |
| [oMLX](omlx.md) | MLX model directory on Apple silicon | `http://127.0.0.1:8000/v1` |
| [Compatible FIM server](compatible.md#api-contract) | A model that accepts raw FIM prompts | Local HTTP(S) or explicitly allowed remote HTTPS |
| [Responses API](responses.md#responses-api-mode) | An instruction-following model such as GPT-6 Luna or GPT-6.1 Terra | For OpenAI, `https://api.openai.com/v1` |
| [Anthropic Messages](anthropic.md) | Claude Haiku, Sonnet or Opus | `https://api.anthropic.com/v1` |

The [oMLX guide](omlx.md) uses Qwen2.5-Coder 1.5B Base with Go and Markdown adapters. The llama.cpp guide uses Qwen2.5-Coder 1.5B Base. Both use [Apache 2.0](../models/index.md#model-licenses). Once you install the extension, server and model locally, completions work offline.

!!! note "Working in SSH, a container or WSL?"
    Loopback points to the machine or environment running the workspace extension host. Confirm where the request will go, including any proxy or tunnel, before sending code.

## How much memory do I need?

Use the table to size a single model. **1.5B** and **7B** describe billions of parameters. **4-bit** and **8-bit** describe the precision of the weights. Download one format for your server. Leave room for VS Code, your OS and other applications in addition to the server’s peak.

| Model | Server | Weight format | Weights on disk | Peak server memory |
| --- | --- | --- | ---: | ---: |
| OpenInline Go FIM 1.5B | oMLX | MLX 4-bit | 0.87 GB | 2.64 GB |
| OpenInline Go FIM 1.5B | oMLX | MLX 8-bit | 1.64 GB | 3.32 GB |
| Qwen2.5-Coder 1.5B Base | oMLX | MLX 8-bit | 1.64 GB | 3.33 GB |
| OpenInline Go FIM 7B | oMLX | MLX 4-bit | 4.28 GB | 5.97 GB |
| OpenInline Go FIM 7B | oMLX | MLX 8-bit | 8.09 GB | 9.67 GB |
| Qwen2.5-Coder 7B Base | oMLX | MLX 4-bit | 4.28 GB | 5.97 GB |
| Qwen2.5-Coder 7B Base | oMLX | MLX 8-bit | 8.09 GB | 9.66 GB |
| Qwen2.5-Coder 1.5B Base | llama.cpp | GGUF Q8_0 (8-bit) | 1.65 GB | 2.07 GB |

We measured one warm model at a time on an M5 Ultra Mac Studio with prompt caching off. The [OpenInline 0.11.0 Go comparison](../performance/go-fim.md) used Go FIM v0.3.0 and oMLX 0.8.5. The [older llama.cpp measurement](../performance/results.md#base-model-comparison) used OpenInline 0.2.0. We measured physical footprint for oMLX and resident set size for llama.cpp. Compare peaks within the same server. Downloads also include tokenizer and configuration files.

[Compare Java models](../performance/java-fim.md) · [Compare Rust models](../performance/rust-fim.md) · [Compare Markdown models](../performance/markdown.md) · [Earlier Go results](../performance/results.md#openinline-060)

### Keeping multiple models loaded { #using-two-models }

For several specialties on the same base, [use LoRA profiles](omlx.md#language-profiles) in oMLX 0.8.8 or later. [Compare measured peaks for five adapters and separate models](../performance/index.md#profile-switching).

In [three-language switching tests](../performance/index.md#switching-languages-in-vs-code), the combined server peak was **6.10 GB** with three 1.5B 8-bit models. Using 7B 4-bit for Java and Markdown alongside 1.5B 8-bit for Go raised it to **11.50 GB**. Three 7B 8-bit models peaked at **25.52 GB**.

For [Go, Rust and Markdown](../performance/rust-fim.md#switching-to-rust-in-vs-code), check the combined peak for all three models. For two unadapted models, see the [earlier Go and Markdown tests](../performance/markdown.md#switching-between-go-and-markdown).

If memory is tight, start with one model, try the [`compact` context preset](../configuration/reference.md#openinlinecontext) and check your server’s cache settings. In llama.cpp, [`--cache-ram 0`](llama-cpp.md#optional-server-tuning) disables the extra prompt cache. Compare [server latency and cache settings](../performance/results.md#server-comparison) before tuning further.

## Authentication

Choose the endpoint first. Run **OpenInline: Set or Clear API Key** and enter the key itself. OpenInline sends the key in `x-api-key` for Anthropic and supplies the `Bearer` prefix for other modes. The key is stored separately for each normalized API base in VS Code SecretStorage.

Changing the host, port or base path can select a different key. To delete a key, return to its endpoint and submit an empty field. Escape cancels. Remove remote keys before turning off remote access. See [Privacy](../PRIVACY.md).
