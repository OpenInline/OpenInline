# Run llama.cpp

Use `llama-server` to load a GGUF model file. The example uses [Qwen2.5-Coder 1.5B Base Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-1.5B-Q8_0-GGUF). This [Apache 2.0 checkpoint](../models/index.md#model-licenses) uses the default `qwen` template. See [measured latency and memory](../performance/results.md#base-model-comparison).

## Install the tools

Follow the [llama.cpp installation guide](https://github.com/ggml-org/llama.cpp/blob/master/docs/install.md) and [Hugging Face CLI guide](https://huggingface.co/docs/huggingface_hub/en/guides/cli). On macOS with Homebrew you can install llama.cpp with `brew install llama.cpp`. Check that `llama-server --help` and `hf --help` both work in your terminal.

## Download and serve

Use a directory outside your project. Download the weights once.

```sh
hf download ggml-org/Qwen2.5-Coder-1.5B-Q8_0-GGUF qwen2.5-coder-1.5b-q8_0.gguf --local-dir .
```

Start the server in that directory and leave the terminal open. Use an available port. If you change it, update the endpoint below too.

```sh
llama-server -m qwen2.5-coder-1.5b-q8_0.gguf --alias coder --host 127.0.0.1 --port 8080 -c 8192 -np 1 --cache-ram 0
```

`--alias` sets the model ID. This example uses one parallel slot and an 8,192-token context. Wait for the server to finish loading.

## Optional server tuning

The example uses `--cache-ram 0` to limit memory use by disabling the extra cache for previous prompts. If you often revisit identical prompts, try a larger cache. Our [1.5B benchmark](../performance/results.md#base-model-comparison) also set `--seed 4107`.

To try n-gram drafting with the extra cache disabled, stop the server and run this command in the same directory. It uses the last three tokens to find a previous match and proposes up to four more tokens. No second model or OpenInline setting is needed.

```sh
llama-server -m qwen2.5-coder-1.5b-q8_0.gguf --alias coder \
  --host 127.0.0.1 --port 8080 -c 8192 -np 1 --cache-ram 0 \
  --spec-type ngram-simple --spec-ngram-simple-size-n 3 --spec-ngram-simple-size-m 4
```

Our [drafting measurements](../performance/results.md#llamacpp-drafting-and-memory) used Qwen2.5-Coder 3B under its research license on build 12977. We used ordinary decoding for the 1.5B comparison. Check `llama-server --help` for your version. To compare speeds, use the same `--cache-ram` value with and without drafting.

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
