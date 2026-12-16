# Choose a server

Choose one server and set its API base URL in VS Code. You can [select a different model for each language](../configuration/index.md#choose-a-model-by-language) on that server. All selections share the endpoint, API key and prompt format.

| Setup | Model format in the example | API base |
| --- | --- | --- |
| [llama.cpp](llama-cpp.md) | GGUF file | `http://127.0.0.1:8080/v1` |
| [oMLX](omlx.md) | MLX model directory on Apple silicon | `http://127.0.0.1:8000/v1` |
| [Compatible FIM server](compatible.md#api-contract) | A model that accepts raw FIM prompts | Local HTTP(S) or explicitly allowed remote HTTPS |
| [Responses API](compatible.md#responses-api-mode) | An instruction-following model such as GPT-6 Luna or GPT-6.1 Terra | For OpenAI, `https://api.openai.com/v1` |

The oMLX guide uses [OpenInline Go FIM 1.5B](omlx.md). The llama.cpp guide uses Qwen2.5-Coder 1.5B Base. Both use [Apache 2.0](../models/index.md#model-licenses). Once you install the extension, server and model locally, completions work offline.

!!! note "Working in SSH, a container or WSL?"
    Loopback points to the machine or environment running the workspace extension host. Confirm where the request will go, including any proxy or tunnel, before sending code.

## How much memory do I need?

For Go on Apple silicon, oMLX peaked at **3.32 GB** with OpenInline Go FIM 1.5B 8-bit, **5.97 GB** with 7B 4-bit and **9.67 GB** with 7B 8-bit. Leave additional memory for VS Code, your operating system and other applications.

For Markdown, the [1.5B v0.1.0-rc1 writing model](../performance/markdown.md#speed-and-memory-in-vs-code) peaked at 2.45 GB in 8-bit and 1.70 GB in 4-bit. Running both the Go and Markdown 1.5B 8-bit models on one server peaked at 4.24 GB in a short switching test.

**1.5B** and **7B** describe model size in billions of parameters. **4-bit** and **8-bit** describe how the model weights are quantized. For the 1.5B model, download either the MLX files for oMLX or the GGUF file for llama.cpp. You only need one format.

The weight files take up disk space. While running, the server also needs memory to process prompts and generate suggestions.

| Model | Server | Weight format | Weights on disk | Peak server memory |
| --- | --- | --- | ---: | ---: |
| OpenInline Go FIM 1.5B | oMLX | MLX 8-bit | 1.64 GB | 3.32 GB |
| Qwen2.5-Coder 1.5B Base | oMLX | MLX 8-bit | 1.64 GB | 3.31 GB |
| OpenInline Go FIM 7B | oMLX | MLX 4-bit | 4.28 GB | 5.97 GB |
| OpenInline Go FIM 7B | oMLX | MLX 8-bit | 8.09 GB | 9.67 GB |
| Qwen2.5-Coder 7B Base | oMLX | MLX 4-bit | 4.28 GB | 5.97 GB |
| Qwen2.5-Coder 7B Base | oMLX | MLX 8-bit | 8.09 GB | 9.66 GB |
| Qwen2.5-Coder 1.5B Base | llama.cpp | GGUF Q8_0 (8-bit) | 1.65 GB | 2.07 GB |

We tested one model at a time on an M5 Ultra Mac Studio with the server prompt cache off. The MLX results come from the [Go FIM 1.5B and 7B prerelease benchmarks](../performance/go-fim.md) with OpenInline 0.6.0. The llama.cpp row comes from the 0.2.0 replay. We measured the macOS physical footprint for oMLX and resident set size for llama.cpp. The two methods count memory differently, so compare peaks within the same server.

[Compare memory, latency and correctness across eight MLX checkpoints](../performance/results.md#go-correctness-and-latency), or see the [earlier oMLX and llama.cpp comparison](../performance/results.md#base-model-comparison).

**Using a separate model for Markdown?** In our writing tests, oMLX peaked at **5.27 GB** with Qwen2.5-Coder 7B Base 4-bit alone. When we kept that model loaded alongside Qwen2.5-Coder 1.5B Base 8-bit for Go, the peak was **7.73 GB**. [See the Markdown and model-switching benchmarks](../performance/markdown.md#markdown-quality-and-latency).

If memory is tight, start with one model, try the [`compact` context preset](../configuration/reference.md#openinlinecontext) and check your server’s cache settings. In llama.cpp, [`--cache-ram 0`](llama-cpp.md#optional-server-tuning) disables the extra prompt cache. Compare [server latency and cache settings](../performance/results.md#server-comparison) before tuning further.

## Authentication

Choose the endpoint first. Run **OpenInline: Set or Clear API Key** and enter the key itself. OpenInline supplies the `Bearer` prefix. The key is stored separately for each normalized API base in VS Code SecretStorage.

Changing the host, port or base path can select a different key. To delete a key, return to its endpoint and submit an empty field. Escape cancels. Remove remote keys before turning off remote access. See [Privacy](../PRIVACY.md).
