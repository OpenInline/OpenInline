# Choose a server

OpenInline has one HTTP client. All enabled languages share an endpoint, model, key and prompt format. Pick the server that runs your model, then configure its API base in VS Code.

| Setup | Model format in the example | API base |
| --- | --- | --- |
| [llama.cpp](llama-cpp.md) | GGUF file | `http://127.0.0.1:8080/v1` |
| [oMLX](omlx.md) | MLX model directory on Apple silicon | `http://127.0.0.1:8000/v1` |
| [Compatible server](compatible.md) | Whatever the server loads for raw FIM | Local HTTP(S) or explicitly allowed remote HTTPS |

The example downloads are about 3.3 GB each. Allow additional memory for the running server, context, editor and operating system. Install **one** server to start.

!!! note "Working in SSH, a container or WSL?"
    Loopback points to the machine or environment running the workspace extension host. Confirm where the request will go, including any proxy or tunnel, before sending code.

## Authentication

Choose the endpoint first. Run **OpenInline: Set or Clear API Key** and enter the key itself. OpenInline supplies the `Bearer` prefix. The key is stored separately for each normalized API base in VS Code SecretStorage.

Changing the host, port or base path can select a different key. To delete a key, return to its endpoint and submit an empty field. Escape cancels. Remove remote keys before turning off remote access. See [Privacy](../PRIVACY.md).
