# Run llama.cpp

Use `llama-server` to load a GGUF model file. The example uses [Qwen2.5-Coder 3B Base Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF). The published MLX timings apply to a different runtime and checkpoint.

## Install the tools

Follow the [llama.cpp installation guide](https://github.com/ggml-org/llama.cpp/blob/master/docs/install.md) and [Hugging Face CLI guide](https://huggingface.co/docs/huggingface_hub/en/guides/cli). On macOS with Homebrew you can install llama.cpp with `brew install llama.cpp`. Check that `llama-server --help` and `hf --help` both work in your terminal.

## Download and serve

Use a directory outside your project. Download the weights once.

```sh
hf download ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF qwen2.5-coder-3b-q8_0.gguf --local-dir .
```

Start the server in that directory and leave the terminal open. Use an available port. If you change it, update the endpoint below too.

```sh
llama-server -m qwen2.5-coder-3b-q8_0.gguf --alias coder --host 127.0.0.1 --port 8080 -c 8192 -np 1
```

`--alias` sets the model ID. This example uses one parallel slot and an 8192-token context. Wait for the server to finish loading.

## Connect

Run **Preferences: Open User Settings (JSON)** and merge these keys into the existing object.

```json
{
  "openInline.endpoint": "http://127.0.0.1:8080/v1",
  "openInline.model": "coder",
  "openInline.template": "qwen"
}
```

Run **OpenInline: Check Connection** and [try the Go sample](../getting-started/index.md#4-fill-a-gap). To use the model again after stopping the server, repeat just the server command.
