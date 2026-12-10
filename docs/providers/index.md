# Choose a server

Choose one server and set its API base URL in VS Code. All enabled languages share the same endpoint, model, key and prompt format.

| Setup | Model format in the example | API base |
| --- | --- | --- |
| [llama.cpp](llama-cpp.md) | GGUF file | `http://127.0.0.1:8080/v1` |
| [oMLX](omlx.md) | MLX model directory on Apple silicon | `http://127.0.0.1:8000/v1` |
| [Compatible server](compatible.md) | A model that accepts raw FIM prompts | Local HTTP(S) or explicitly allowed remote HTTPS |

Both examples use Qwen2.5-Coder 3B Base. Each download is about 3.3 GB. Allow additional memory for the server, context, editor and operating system. Once you install the extension, server and model locally, completions work offline.

!!! note "Working in SSH, a container or WSL?"
    Loopback points to the machine or environment running the workspace extension host. Confirm where the request will go, including any proxy or tunnel, before sending code.

Compare [server latency and cache settings](../performance/results.md#server-comparison) for a single editor.

## Authentication

Choose the endpoint first. Run **OpenInline: Set or Clear API Key** and enter the key itself. OpenInline supplies the `Bearer` prefix. The key is stored separately for each normalized API base in VS Code SecretStorage.

Changing the host, port or base path can select a different key. To delete a key, return to its endpoint and submit an empty field. Escape cancels. Remove remote keys before turning off remote access. See [Privacy](../PRIVACY.md).
