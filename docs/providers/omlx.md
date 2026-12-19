# Run oMLX on Apple silicon

This setup serves one Go model on your Mac. If you already have oMLX running, [connect VS Code](#connect-vs-code) to its existing API base.

## 1. Install the tools

Install [oMLX](https://github.com/jundot/omlx) with its command-line tools and the [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/en/guides/cli). Check that `omlx serve --help` and `hf --help` work in Terminal.

## 2. Download a model { #prepare-the-model-directory }

For Go, start with [OpenInline Go FIM 1.5B 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit/tree/v0.3.0). This standalone model already includes the Go tuning. Leave the LoRA setting empty. [Compare latency and memory](../performance/go-fim.md).

Download it once, in its own folder outside your project. If you prefer another model, [choose an alternative](#choose-a-checkpoint) instead.

```sh
hf download OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit --revision v0.3.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit"
```

## 3. Start the server { #launch-and-connect }

Pass the **parent** directory of the model folder to `--model-dir`.

```sh
omlx serve --base-path "$HOME/.openinline-omlx" --model-dir "$HOME/Models" --host 127.0.0.1 --port 8000
```

Leave this terminal running. To restart the server later, repeat just the launch command.

## 4. Connect VS Code { #connect-vs-code }

Run **OpenInline: Open Settings** and check the endpoint and template in **User** settings. These values are the defaults for local FIM.

```json
{
  "openInline.apiMode": "fim",
  "openInline.endpoint": "http://127.0.0.1:8000/v1",
  "openInline.template": "qwen"
}
```

If authentication is enabled, [save the server key](index.md#authentication). Run **OpenInline: Select Model** and choose the ID the server lists. For this download, look for `Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit`.

## 5. Verify a completion

Run **OpenInline: Check Connection** to confirm model discovery. Then [fill a gap in a saved Go file](../getting-started/index.md#4-fill-a-gap). If the model appears in the list but returns nothing, [check the active language and timeout](../troubleshooting/index.md#no-suggestions-after-switching-models).

## Choose a checkpoint

Use one folder per model. For several languages, [assign each model by its server ID](../configuration/models.md). If you already have an unadapted base, you can [load a matching LoRA](#use-the-lora-with-an-existing-base).

<details markdown="1">
<summary>Go FIM 7B</summary>

### 7B checkpoints

The 7B **v0.3.0** prerelease uses the same `qwen` template. Choose one command.

[7B 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-4bit/tree/v0.3.0) uses less memory than 8-bit. [Compare both models](../performance/go-fim.md#how-long-can-you-wait).

```sh
hf download OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-4bit --revision v0.3.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-7B-Go-FIM-MLX-4bit"
```

[7B 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-8bit/tree/v0.3.0) uses more memory. Check the [deadline comparison](../performance/go-fim.md#how-long-can-you-wait) before choosing.

```sh
hf download OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-8bit --revision v0.3.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-7B-Go-FIM-MLX-8bit"
```

</details>

<details markdown="1">
<summary>Qwen2.5-Coder base models</summary>

### Optional alternatives

For general code and writing, or to use the separate LoRA, download the [unadapted 1.5B base](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit).

```sh
hf download mlx-community/Qwen2.5-Coder-1.5B-8bit --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-8bit"
```

To use the fused model for Go only, download the unadapted base alongside it. In [User Settings](../configuration/models.md#choose-a-model-by-language), set the base as the default and assign the fused model to `go`. This works with the standard oMLX 0.8.5 release and two model folders.

For [Markdown with an unadapted model](../configuration/languages.md#two-base-models-on-omlx), download [7B Base 4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-4bit) alongside your chosen 1.5B model. The same server can serve both folders.

```sh
hf download mlx-community/Qwen2.5-Coder-7B-4bit --local-dir "$HOME/Models/Qwen2.5-Coder-7B-4bit"
```

</details>

<details markdown="1">
<summary>Java FIM</summary>

### Java FIM

Start with the [1.5B 8-bit checkpoint](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Java-FIM-MLX-8bit/tree/v0.1.0) for fast suggestions. For [7B 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-MLX-4bit/tree/v0.1.0) or [7B 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-MLX-8bit/tree/v0.1.0), change the first line to the corresponding folder name. These standalone models already include the Java tuning.

```sh
model=Qwen2.5-Coder-1.5B-Java-FIM-MLX-8bit
hf download "OpenInline/$model" --revision v0.1.0 --local-dir "$HOME/Models/$model"
```

Once the server lists the model, enable **Code** and **Additional Languages**. Open a Java file, click OpenInline in the status bar and choose **Model for java**. Pick the Java model ID. [Compare speed, memory and completion quality](../performance/java-fim.md).

</details>

<details markdown="1">
<summary>Rust FIM</summary>

### Rust FIM

Use [1.5B 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Rust-FIM-MLX-8bit/tree/v0.1.0) for a small download. To try [7B 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Rust-FIM-MLX-4bit/tree/v0.1.0) or [7B 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Rust-FIM-MLX-8bit/tree/v0.1.0), change the model name in the first line. These models already include the Rust tuning. Leave the LoRA setting empty.

```sh
model=Qwen2.5-Coder-1.5B-Rust-FIM-MLX-8bit
hf download "OpenInline/$model" --revision v0.1.0 --local-dir "$HOME/Models/$model"
```

Once oMLX lists the model, [assign it to Rust files](../configuration/languages.md#use-a-rust-model). [Compare Rust completions, latency and memory](../performance/rust-fim.md).

</details>

<details markdown="1">
<summary>Markdown FIM 1.5B and 7B</summary>

### Markdown FIM 1.5B

For a small English writing model, download the [fused 8-bit build](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-8bit/tree/v0.2.0) alongside your coding model. The download is about 1.65 GB. It already includes the adapter, so leave the LoRA unset.

```sh
hf download OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-8bit --revision v0.2.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-8bit"
```

Once oMLX lists the model, [select it for Markdown](../configuration/languages.md#use-a-different-model-for-writing). For a smaller download, replace `8bit` with `4bit` in both names. The [4-bit build](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-4bit/tree/v0.2.0) is about 880 MB.

### Markdown FIM 7B

For English drafting, download the [8-bit model](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-MLX-8bit/tree/v0.2.0) into its own folder alongside your coding model. This download is about 8.10 GB. The [4-bit build](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-MLX-4bit/tree/v0.2.0) is about 4.30 GB. To use it, replace `8bit` with `4bit` in both names below.

```sh
hf download OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-MLX-8bit --revision v0.2.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-7B-Markdown-FIM-MLX-8bit"
```

Both builds already include the adapter. Leave the LoRA unset. Once the server lists the model, [choose it for Markdown only](../configuration/languages.md#use-a-different-model-for-writing). The model can suggest unsupported facts, so review insertions before accepting.

</details>

## Use the LoRA with an existing base

Match the adapter to the size of your unadapted **Qwen2.5-Coder Base**. If your model directory differs, replace `$HOME/Models` in the command.

<details markdown="1">
<summary>Go LoRA</summary>

### Go adapters

**1.5B** · We tested the [1.5B adapter](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA/tree/v0.3.0) on 4-bit and 8-bit Qwen2.5-Coder 1.5B Base.

```sh
hf download OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA --revision v0.3.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-Go-FIM-LoRA"
```

**7B** · The [7B adapter](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-LoRA/tree/v0.3.0) requires Qwen2.5-Coder 7B Base. [Compare it with the standalone models](../performance/go-fim.md#fresh-requests).

```sh
hf download OpenInline/Qwen2.5-Coder-7B-Go-FIM-LoRA --revision v0.3.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-7B-Go-FIM-LoRA"
```

</details>

<details markdown="1">
<summary>Java LoRA</summary>

### Java adapters

For an unadapted Qwen2.5-Coder base, choose the [1.5B](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Java-FIM-LoRA/tree/v0.1.0) or [7B](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-LoRA/tree/v0.1.0) adapter of the same size. Set `size=7B` for the larger base.

```sh
size=1.5B
adapter="Qwen2.5-Coder-${size}-Java-FIM-LoRA"
hf download "OpenInline/$adapter" --revision v0.1.0 --local-dir "$HOME/Models/$adapter"
```

</details>

<details markdown="1">
<summary>Rust LoRA</summary>

### Rust adapters

For an unadapted Qwen2.5-Coder base, choose the [1.5B](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Rust-FIM-LoRA/tree/v0.1.0) or [7B](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Rust-FIM-LoRA/tree/v0.1.0) adapter of the same size. Set `size=7B` for the larger base.

```sh
size=1.5B
adapter="Qwen2.5-Coder-${size}-Rust-FIM-LoRA"
hf download "OpenInline/$adapter" --revision v0.1.0 --local-dir "$HOME/Models/$adapter"
```

</details>

<details markdown="1">
<summary>Markdown LoRA</summary>

### Markdown adapters

Choose the [1.5B adapter](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-LoRA/tree/v0.2.0) or [7B adapter](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-LoRA/tree/v0.2.0) to match your base. For 7B, change the size in the first line.

```sh
size=1.5B
adapter="Qwen2.5-Coder-${size}-Markdown-FIM-LoRA"
hf download "OpenInline/$adapter" --revision v0.2.0 --local-dir "$HOME/Models/$adapter"
```

</details>

### Enable an adapter

1. Place the adapter folder alongside the base model folder. It should contain `adapter_config.json` and `adapter_model.safetensors`.
2. In oMLX 0.8.5, open **Advanced Settings** for the base model. Under **LoRA Adapter**, select the downloaded adapter, save and reload the model.
3. In VS Code, select the **base model’s ID** in Quick Settings. For a writing adapter, enable **Markdown** and select that ID under **Markdown model**. For code, open the corresponding file and choose **Model for go**, **Model for java** or **Model for rust**. Java and Rust require **Additional Languages**.

The adapter applies to every request for that model, including requests from other clients. To return to the original weights, choose **None** under **LoRA Adapter** and reload. For different tuning in Go, Java, Rust or Markdown, [assign a separate standalone model to each language](../configuration/models.md).

## Optional server tuning

<details markdown="1">
<summary>Cache behavior for a single editor</summary>

### Prompt caching

For one editor that sends a different prompt on most keystrokes, try disabling the server’s prefix cache. Stop the example server first. Use a separate base path because oMLX 0.8.5 saves these options.

```sh
omlx serve --base-path "$HOME/.openinline-omlx-editor" --model-dir "$HOME/Models" \
  --host 127.0.0.1 --port 8000 --max-concurrent-requests 1 --no-cache
```

We tested caching separately on the research-licensed Qwen2.5-Coder 3B with one slot and 512 Go gaps. Median completion time fell from 263 ms with a 2 GB SSD cache to 189 ms with caching off. When we revisited identical prompts across four files, the SSD cache returned the first text in 48 ms instead of 109 ms. [Compare the server runs](../performance/results.md#server-comparison).

`--no-cache` disables oMLX’s paged cache, which can store prompt state on disk. [OpenInline can still reuse suggestions](../performance/measure.md#context-and-reuse) in memory.

To switch back, stop the test server and restart the original command. If other clients share your server, keep enough request slots for them. Raising the limit from one to eight had little effect on a single client.

</details>

<details markdown="1">
<summary>Reduce buffering for short completions</summary>

### Burst Decode for short suggestions

If this server mainly handles autocomplete, try **Burst Decode → Off** in oMLX’s server settings. In the tested build, Balanced lets the server group up to about 100 ms of decoding work for a single request. A shorter burst lets OpenInline see the next chunk and stop generation sooner.

| Qwen2.5-Coder Base | Median Go insertion, Balanced → Off | Correct within 250 ms, Balanced → Off |
| --- | ---: | ---: |
| 1.5B 8-bit | 161 → 106 ms | 44 → 48 of 107 |
| 7B 4-bit | 287 → 250 ms | 15 → 30 of 107 |

Each model returned identical text in all three modes tested (Balanced, Light and Off), on 107 Go gaps and 24 additional-language gaps. For a server shared with chat or batch jobs, measure those workloads before changing its setting. [All timings and setup](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.5#omlx-burst-decode)

</details>

<details markdown="1">
<summary>Context copying and drafting</summary>

### Speculative decoding

oMLX 0.8.5 can [copy tokens from earlier in the prompt](https://github.com/jundot/omlx/blob/f7a8136f5166d33813c5a663e4cd8fbfc7806c01/omlx/patches/mlx_lm_mtp/context_copy.py) to propose a continuation in supported Lightning MTP and DFlash configurations. The model checks those tokens before returning them.

Qwen2.5-Coder 1.5B Base has no built-in multi-token prediction (MTP) head. This oMLX build has no standalone context-copy switch for it. Our oMLX tests used ordinary decoding. For n-gram drafting with this model family, see the [llama.cpp setup](llama-cpp.md#optional-server-tuning).

</details>
