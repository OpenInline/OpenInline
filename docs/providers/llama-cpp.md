# Run llama.cpp

Use `llama-server` to load a GGUF model file. The example uses [Qwen2.5-Coder 1.5B Base Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-1.5B-Q8_0-GGUF). This [Apache 2.0 checkpoint](../models/index.md#model-licenses) uses the default `qwen` template. See [measured latency and memory](../performance/results.md#base-model-comparison).

## 1. Install the tools { #install-the-tools }

Follow the [llama.cpp installation guide](https://github.com/ggml-org/llama.cpp/blob/master/docs/install.md) and [Hugging Face CLI guide](https://huggingface.co/docs/huggingface_hub/en/guides/cli). On macOS with Homebrew you can install llama.cpp with `brew install llama.cpp`. Check that `llama-server --help` and `hf --help` both work in your terminal.

## 2. Download a model { #download-and-serve }

Use a directory outside your project. Download the weights once.

```sh
hf download ggml-org/Qwen2.5-Coder-1.5B-Q8_0-GGUF qwen2.5-coder-1.5b-q8_0.gguf --local-dir .
```

## 3. Start the server

Start the server in that directory and leave the terminal open. Use an available port. If you change it, update the endpoint below too.

```sh
llama-server -m qwen2.5-coder-1.5b-q8_0.gguf --alias coder --host 127.0.0.1 --port 8080 -c 8192 -np 1 --cache-ram 0
```

`--alias` sets the model ID. This example uses one parallel slot and an 8,192-token context. Wait for the server to finish loading.

## 4. Connect VS Code { #connect }

Run **Preferences: Open User Settings (JSON)** and merge these keys into the existing object.

```json
{
  "openInline.apiMode": "fim",
  "openInline.endpoint": "http://127.0.0.1:8080/v1",
  "openInline.model": "coder",
  "openInline.template": "qwen"
}
```

## 5. Verify a completion

Run **OpenInline: Check Connection** to confirm the server lists `coder`, then [try the Go sample](../getting-started/index.md#4-fill-a-gap) to test generation. To use the model again after stopping the server, repeat just the server command.

## Other models

Each example below runs a server on port 8080. Stop the first server before reusing that port. The variable assignments use a POSIX shell.

<details markdown="1">
<summary>Go FIM</summary>

### Go FIM

Choose a standalone Go FIM v0.3.0 model from the [1.5B](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-GGUF/tree/v0.3.0) or [7B](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-GGUF/tree/v0.3.0) release. Set `size` to `1.5B` or `7B`. Use `Q8_0` for 8-bit weights or `Q4_K_M` for a smaller download. Both include the Go tuning.

```sh
size=1.5B
quant=Q8_0
file="OpenInline-Go-${size}-FIM-${quant}.gguf"
hf download "OpenInline/Qwen2.5-Coder-${size}-Go-FIM-GGUF" "$file" --revision v0.3.0 --local-dir .
llama-server -m "$file" --alias go-fim --host 127.0.0.1 --port 8080 -c 8192 -np 1 --cache-ram 0
```

Keep the endpoint and `qwen` template from [step 4](#connect). Set **Default model** to `go-fim` in Quick Settings. If you already have a Go override, open a Go file and choose **Use default model** under **Model for go**. Run **OpenInline: Check Connection** and [try a completion](../getting-started/index.md#4-fill-a-gap).

</details>

<details markdown="1">
<summary>Java FIM</summary>

### Java FIM

Choose one standalone GGUF from [1.5B](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Java-FIM-GGUF/tree/v0.1.0) or [7B](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-GGUF/tree/v0.1.0). To serve Java instead of the example above, set the size and quantization (`Q8_0` or `Q4_K_M`) and run the following commands.

```sh
size=1.5B
file="OpenInline-Java-${size}-FIM-Q8_0.gguf"
hf download "OpenInline/Qwen2.5-Coder-${size}-Java-FIM-GGUF" "$file" --revision v0.1.0 --local-dir .
llama-server -m "$file" --alias java-fim --host 127.0.0.1 --port 8080 -c 8192 -np 1 --cache-ram 0
```

Use the endpoint and template from [step 4](#connect). Enable **Code** and **Additional Languages**. Open a Java file and select `java-fim` under **Model for java**. If this is the only model on the server, also clear the `coder` default in User Settings to leave other languages unassigned. A single-model server only serves its loaded model. To switch between languages with different models, [use one endpoint that lists them all](../configuration/models.md#choose-a-model-by-language).

</details>

<details markdown="1">
<summary>Rust FIM</summary>

### Rust FIM

Choose one standalone GGUF from [1.5B](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Rust-FIM-GGUF/tree/v0.1.0) or [7B](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Rust-FIM-GGUF/tree/v0.1.0). To serve Rust instead of the example above, set the size and quantization (`Q8_0` or `Q4_K_M`) and run the following commands.

```sh
size=1.5B
file="OpenInline-Rust-${size}-FIM-Q8_0.gguf"
hf download "OpenInline/Qwen2.5-Coder-${size}-Rust-FIM-GGUF" "$file" --revision v0.1.0 --local-dir .
llama-server -m "$file" --alias rust-fim --host 127.0.0.1 --port 8080 -c 8192 -np 1 --cache-ram 0
```

[Connect VS Code](#connect), then [choose `rust-fim` for Rust](../configuration/languages.md#use-a-rust-model). If this is your only model, clear the default model to leave other languages unassigned. The [Rust benchmarks](../performance/rust-fim.md) use MLX on oMLX. GGUF timings may differ.

</details>

<details markdown="1">
<summary>Markdown FIM 1.5B and 7B</summary>

### Markdown FIM 1.5B

To serve just the [1.5B writing model](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-GGUF/tree/v0.2.0), use these commands in place of the coding example above. Choose `Q8_0` or replace it with `Q4_K_M` for a smaller file.

```sh
file="OpenInline-Markdown-1.5B-FIM-Q8_0.gguf"
hf download OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-GGUF "$file" \
  --revision v0.2.0 --local-dir .
llama-server -m "$file" --alias markdown-1.5b \
  --host 127.0.0.1 --port 8080 -c 8192 -np 1 --cache-ram 0
```

Keep the endpoint and `qwen` template above. In Quick Settings, turn off **Code**, enable **Markdown** and choose `markdown-1.5b` under **Markdown model**. [Review the limitations](../performance/markdown.md#when-should-the-model-stay-silent) before accepting suggestions.

### Markdown FIM 7B

To try [the 7B writing model](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-GGUF/tree/v0.2.0), use the following commands in place of the coding example above. Choose one file. For a smaller download, change `Q8_0` to `Q4_K_M` in the filename. Both include the Markdown adapter.

```sh
file="OpenInline-Markdown-7B-FIM-Q8_0.gguf"
hf download OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-GGUF "$file" \
  --revision v0.2.0 --local-dir .
llama-server -m "$file" --alias markdown-7b \
  --host 127.0.0.1 --port 8080 -c 8192 -np 1 --cache-ram 0
```

This command serves only the writing model. For a writing-only session, turn off **Code** in Quick Settings, turn on **Markdown** and select `markdown-7b` under **Markdown model**. Use the endpoint and `qwen` template above. The `coder` alias belongs to the earlier example. OpenInline shares one endpoint across languages. To keep a separate coding model available at the same time, use a server that lists both IDs.

[Check the limitations](../performance/markdown.md#when-should-the-model-stay-silent) before accepting facts, dates or commands.

</details>

<details markdown="1">
<summary>Prompt caching and n-gram drafting</summary>

## Optional server tuning

The example uses `--cache-ram 0` to limit memory use by disabling the extra cache for previous prompts. If you often revisit identical prompts, try a larger cache. Our [1.5B benchmark](../performance/results.md#base-model-comparison) also set `--seed 4107`.

To try n-gram drafting with the extra cache disabled, stop the server and run this command in the same directory. It uses the last three tokens to find a previous match and proposes up to four more tokens. No second model or OpenInline setting is needed.

```sh
llama-server -m qwen2.5-coder-1.5b-q8_0.gguf --alias coder \
  --host 127.0.0.1 --port 8080 -c 8192 -np 1 --cache-ram 0 \
  --spec-type ngram-simple --spec-ngram-simple-size-n 3 --spec-ngram-simple-size-m 4
```

Our [drafting measurements](../performance/results.md#llamacpp-drafting-and-memory) used Qwen2.5-Coder 3B under its research license on build 12977. We used ordinary decoding for the 1.5B comparison. Check `llama-server --help` for your version. To compare speeds, use the same `--cache-ram` value with and without drafting.

</details>
