# Choose a server

Choose one server and set its API base URL in VS Code. All languages share the endpoint, API key and prompt format. Markdown can use a [different model on the same server](../configuration/index.md#use-a-different-model-for-writing).

| Setup | Model format in the example | API base |
| --- | --- | --- |
| [llama.cpp](llama-cpp.md) | GGUF file | `http://127.0.0.1:8080/v1` |
| [oMLX](omlx.md) | MLX model directory on Apple silicon | `http://127.0.0.1:8000/v1` |
| [Compatible server](compatible.md) | A model that accepts raw FIM prompts | Local HTTP(S) or explicitly allowed remote HTTPS |

Both examples use [Qwen2.5-Coder 1.5B Base under Apache 2.0](../models/index.md#model-licenses). Once you install the extension, server and model locally, completions work offline.

!!! note "Working in SSH, a container or WSL?"
    Loopback points to the machine or environment running the workspace extension host. Confirm where the request will go, including any proxy or tunnel, before sending code.

## How much memory do I need?

Each 1.5B download is about 1.65 GB. The server also needs memory for the prompt and generation. We measured these peaks on an M5 Ultra Mac Studio with OpenInline 0.2.0 and extra prompt caching disabled.

| Server and model | Peak server memory |
| --- | --- |
| [llama.cpp Q8_0](../performance/results.md#model-memory) without drafting | 2.07 GB resident set size (RSS) |
| [oMLX 8-bit](../performance/results.md#model-memory) | 3.27 GB physical footprint |

These measurements use different accounting methods. Neither figure is a minimum RAM requirement. Leave room for VS Code, the operating system and other applications.

If memory is tight, start with one model, try the [`compact` context preset](../configuration/reference.md#openinlinecontext) and check your server’s cache settings. In llama.cpp, [`--cache-ram 0`](llama-cpp.md#optional-server-tuning) disables the extra prompt cache. Compare [server latency and cache settings](../performance/results.md#server-comparison) before tuning further.

## Authentication

Choose the endpoint first. Run **OpenInline: Set or Clear API Key** and enter the key itself. OpenInline supplies the `Bearer` prefix. The key is stored separately for each normalized API base in VS Code SecretStorage.

Changing the host, port or base path can select a different key. To delete a key, return to its endpoint and submit an empty field. Escape cancels. Remove remote keys before turning off remote access. See [Privacy](../PRIVACY.md).
