# Run oMLX on Apple silicon

**For multiple languages, we recommend one base model with LoRA profiles in [oMLX 0.8.8](https://github.com/jundot/omlx/releases/tag/v0.8.8) or later.** OpenInline selects the profile for the file you’re editing. The base stays loaded when you switch tabs.

For Go alone, a [standalone Go model](#standalone-go) is simpler and can finish suggestions faster. [Compare memory and latency](../performance/index.md#profile-switching) before choosing.

## 1. Install the tools

Install [oMLX](https://github.com/jundot/omlx) with its command-line tools and the [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/en/guides/cli). Check `omlx serve --help` and `hf --help` in Terminal.

## 2. Download the weights { #prepare-the-model-directory }

### Share one base across languages { #language-profiles }

For Go and Markdown, use the three downloads below. For all five languages, [use the ready-made profile files](#profile-files) instead.

Start with unadapted **Qwen2.5-Coder 1.5B Base**. A LoRA contains only the extra weights for a specialty. Each adapter must match the size of the base model. Never attach an adapter to a fused checkpoint, which already includes the tuning.

```sh
hf download mlx-community/Qwen2.5-Coder-1.5B-8bit \
  --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-8bit"
hf download OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA --revision v0.4.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-Go-FIM-LoRA"
hf download OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-LoRA --revision v0.2.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-Markdown-FIM-LoRA"
```

Already have a matching base? Skip the first download. Keep each adapter in its own folder alongside the base. For other languages or sizes, use the [adapter list](#use-the-lora-with-an-existing-base). Once the downloads finish, [start the server](#launch-and-connect).

### Set up all five adapters from files { #profile-files }

These examples use **oMLX 0.8.8** and **1.5B 8-bit**. They keep the base available as `coder` and add `coder:go`, `coder:md`, `coder:java`, `coder:rust` and `coder:ts`. TypeScript and TSX share one adapter.

**Download the base and adapters** into `~/Models`. Skip the first `hf download` if you already have the base in that folder. For fewer languages or a different model size, [adjust the example](#customize-profiles) first.

```sh
size=1.5B
bits=8
base="Qwen2.5-Coder-$size-${bits}bit"
hf download "mlx-community/$base" --local-dir "$HOME/Models/$base"

go_version=v0.4.0
if [ "$size" = 7B ]; then go_version=v0.3.0; fi
for language in Go Markdown Java Rust TypeScript; do
  case "$language" in
    Go) version="$go_version" ;;
    Markdown|Java) version=v0.2.0 ;;
    Rust|TypeScript) version=v0.1.0 ;;
  esac
  adapter="Qwen2.5-Coder-$size-$language-FIM-LoRA"
  hf download "OpenInline/$adapter" --revision "$version" --local-dir "$HOME/Models/$adapter"
done
```

**For a fresh setup**, create the settings directory before starting the server. The command below stops if the folder already exists. In that case, [keep your existing settings](#customize-profiles).

```sh
mkdir "$HOME/.openinline-omlx" && open "$HOME/.openinline-omlx"
```

You can [inspect and copy all three JSON files on GitHub](https://github.com/OpenInline/OpenInline/tree/main/docs/assets/omlx) or use the downloads below. Save the two oMLX files in the folder that opens in Finder.

- [Download model_settings.json](../assets/omlx/model_settings.json){ download="model_settings.json" } to name the base `coder` and leave it unadapted.
- [Download model_profiles.json](../assets/omlx/model_profiles.json){ download="model_profiles.json" } to expose all five adapters as model IDs.

[Start the server](#launch-and-connect) and skip profile creation in the dashboard. [Download vscode-settings.json](../assets/omlx/vscode-settings.json){ download="vscode-settings.json" } and merge its contents into VS Code’s **User Settings (JSON)**. The example uses the local endpoint on port 8000, the default `fim` mode and the `qwen` template. Then [verify the active model](#5-verify-a-completion).

#### Customize the profile files { #customize-profiles }

- **Fewer languages.** Remove unwanted languages from the download loop, the matching profile objects from `model_profiles.json` and the corresponding entries in `openInline.languageModels`. For TypeScript, remove both `typescript` and `typescriptreact`. Enabled languages without a mapping use `coder`.
- **Different size or precision.** Set `size` to `1.5B` or `7B` and `bits` to `4` or `8` before downloading. Replace `Qwen2.5-Coder-1.5B-8bit` in **both** oMLX files with the exact base folder name. For 7B, also replace `1.5B` with `7B` in every adapter path. For a different model directory, update those paths and `--model-dir`.
- **Existing server.** The [dashboard](#create-the-profiles) is the easiest way to preserve your settings. To edit the files directly, stop oMLX and back up its settings directory first. Merge the entries under `models` and `profiles` for your base, preserving unrelated settings and profiles. Keep the base’s **LoRA Adapter** set to **None**. If you keep another alias, replace `coder` in every VS Code model ID. Restart oMLX with the same settings directory.

<details markdown="1">
<summary>Use a single Go model instead</summary>

### Standalone Go { #standalone-go }

Download [Go FIM 1.5B 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit/tree/v0.4.0), leave **LoRA Adapter** set to **None** and skip the profile steps.

```sh
hf download OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit --revision v0.4.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit"
```

</details>

## 3. Start the server { #launch-and-connect }

If oMLX is already serving your models, add the folders to its model directory and rescan. Otherwise, pass the **parent** directory to the CLI and leave the terminal running.

```sh
omlx serve --base-path "$HOME/.openinline-omlx" --model-dir "$HOME/Models" --host 127.0.0.1 --port 8000
```

### Create the profiles

Open the dashboard of the server you just started (`http://127.0.0.1:8000/admin` for the example above). If you installed the profile files or downloaded the standalone Go model, [skip to VS Code](#connect-vs-code).

1. Open the base model’s settings. Set **Model Alias** to `coder` and save, or substitute your existing alias in the examples.
2. Select the Go adapter under **LoRA Adapter**. Under **Profiles**, choose **+ New profile**. Use `go` as the API name, enable **Use as API model** and save the profile.
3. Repeat for Markdown with the API name `md`. Keep engine settings such as KV cache quantization identical across profiles so oMLX can share the loaded model.
4. **Restore the base model.** Set **LoRA Adapter** to **None** and save the model settings. Reload the model once.

The dashboard applies each profile as you create it. Without step 4, requests for plain `coder` can get the last adapter you selected. If you edit a profile later, check the base setting again.

## 4. Connect VS Code { #connect-vs-code }

If authentication is enabled, [save the server key](index.md#authentication). If you already merged the [five-adapter settings](#profile-files), [verify a completion](#5-verify-a-completion). Otherwise, run **OpenInline: Quick Settings**.

- **Standalone Go** — Choose `Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit` under **Default model** and [verify a completion](#5-verify-a-completion).
- **Profiles** — Choose `coder` under **Default model**. Open a Go file and choose `coder:go` under **Model for go**. Turn on **Markdown** and choose `coder:md` under **Markdown model**.

The equivalent **User Settings (JSON)** are below. Keep the default `fim` API mode and `qwen` template.

```json
{
  "openInline.endpoint": "http://127.0.0.1:8000/v1",
  "openInline.model": "coder",
  "openInline.markdown": true,
  "openInline.languageModels": {
    "go": "coder:go",
    "markdown": "coder:md"
  }
}
```

<details markdown="1">
<summary>Add Java, Rust and TypeScript</summary>

Create profiles with API names `java`, `rust` and `ts`. Enable **Additional Languages** and merge these entries into your settings. TSX uses the separate VS Code language ID `typescriptreact`. Python and other enabled languages without an override use the base.

```json
{
  "openInline.additionalLanguages": true,
  "openInline.languageModels": {
    "go": "coder:go",
    "markdown": "coder:md",
    "java": "coder:java",
    "rust": "coder:rust",
    "typescript": "coder:ts",
    "typescriptreact": "coder:ts"
  }
}
```

</details>

## 5. Verify a completion

Run **OpenInline: Check Connection** to verify the model IDs, then [try a Go completion](../getting-started/index.md#4-fill-a-gap).

If you set up profiles, switch to a README and trigger another completion. Hover over **OpenInline** to check that the active ID changes from `coder:go` to `coder:md`.

The first request loads the base and compatible exposed adapters. Requests using different adapters can queue behind one another. If a listed profile fails or the default looks wrong, [check the profile settings](../troubleshooting/index.md#profile-routing).

## Choose a checkpoint

Use one folder per model. Use a standalone model if you want one specialty or need to mix different base sizes. A 1.5B adapter and a 7B adapter require separate bases.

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

If you already have a fused Go model and want general completions in other languages, keep both model folders. In [User Settings](../configuration/models.md#choose-a-model-by-language), set the base as the default and assign the fused model to `go`.

For [Markdown with an unadapted model](../configuration/languages.md#two-base-models-on-omlx), download [7B Base 4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-4bit) alongside your chosen 1.5B model. The same server can serve both folders.

```sh
hf download mlx-community/Qwen2.5-Coder-7B-4bit --local-dir "$HOME/Models/Qwen2.5-Coder-7B-4bit"
```

</details>

<details markdown="1">
<summary>Java FIM</summary>

### Java FIM

Start with the [1.5B 8-bit checkpoint](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Java-FIM-MLX-8bit/tree/v0.2.0) for fast suggestions. For [7B 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-MLX-4bit/tree/v0.2.0) or [7B 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-MLX-8bit/tree/v0.2.0), change the first line to the corresponding folder name. These standalone models already include the Java tuning.

```sh
model=Qwen2.5-Coder-1.5B-Java-FIM-MLX-8bit
hf download "OpenInline/$model" --revision v0.2.0 --local-dir "$HOME/Models/$model"
```

Once the server lists the model, enable **Code** and **Additional Languages**. Open a Java file, click OpenInline in the status bar and choose **Model for java**. Pick the Java model ID. The [Java benchmark](../performance/java-fim.md) measured v0.1.0. The [profile comparison](../performance/index.md#profile-switching) used v0.2.0.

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
<summary>TypeScript FIM for TypeScript and TSX</summary>

### TypeScript FIM

For quick suggestions, download [1.5B 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-TypeScript-FIM-MLX-8bit/tree/v0.1.0). To try [7B 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-TypeScript-FIM-MLX-4bit/tree/v0.1.0), change the first line to `model=Qwen2.5-Coder-7B-TypeScript-FIM-MLX-4bit`. Both include the tuning. Leave **LoRA Adapter** set to **None**.

```sh
model=Qwen2.5-Coder-1.5B-TypeScript-FIM-MLX-8bit
hf download "OpenInline/$model" --revision v0.1.0 --local-dir "$HOME/Models/$model"
```

Enable **Code** and **Additional Languages**. In Quick Settings, choose **Model for typescript** with a TypeScript file open. Open a TSX file and choose the same model under **Model for typescriptreact**. [Compare TypeScript and TSX results](../performance/typescript-fim.md).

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

With [language profiles](#language-profiles), you can assign an adapter to a single language. If you prefer the same adapter on every request, [set it on the base model](#enable-an-adapter).

Match the adapter to the size of your unadapted **Qwen2.5-Coder Base**. If your model directory differs, replace `$HOME/Models` in the command.

<details markdown="1">
<summary>Go LoRA</summary>

### Go adapters

**1.5B** · We tested the [1.5B adapter](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA/tree/v0.4.0) on 4-bit and 8-bit Qwen2.5-Coder 1.5B Base.

```sh
hf download OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA --revision v0.4.0 \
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

For an unadapted Qwen2.5-Coder base, choose the [1.5B](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Java-FIM-LoRA/tree/v0.2.0) or [7B](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Java-FIM-LoRA/tree/v0.2.0) adapter of the same size. Set `size=7B` for the larger base.

```sh
size=1.5B
adapter="Qwen2.5-Coder-${size}-Java-FIM-LoRA"
hf download "OpenInline/$adapter" --revision v0.2.0 --local-dir "$HOME/Models/$adapter"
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

<details markdown="1">
<summary>TypeScript LoRA</summary>

### TypeScript adapters

[Compare speed and quality on TypeScript and TSX](../performance/typescript-fim.md).

Choose [1.5B](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-TypeScript-FIM-LoRA/tree/v0.1.0) or [7B](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-TypeScript-FIM-LoRA/tree/v0.1.0) to match your base. For 7B, change the first line.

```sh
size=1.5B
adapter="Qwen2.5-Coder-${size}-TypeScript-FIM-LoRA"
hf download "OpenInline/$adapter" --revision v0.1.0 --local-dir "$HOME/Models/$adapter"
```

</details>

### Enable one adapter for every request { #enable-an-adapter }

1. Place the adapter folder alongside the base model folder. It should contain `adapter_config.json` and `adapter_model.safetensors`.
2. Open the base model’s settings. Under **LoRA Adapter**, select the downloaded adapter, save and reload the model.
3. In VS Code, choose the base model’s ID in **OpenInline: Quick Settings**.

The adapter applies to every request for that model, including requests from other clients. To return to the original weights, choose **None** under **LoRA Adapter** and reload.

## Optional server tuning

<details markdown="1">
<summary>Cache behavior for a single editor</summary>

### Prompt caching

For one editor that sends a different prompt on most keystrokes, try disabling the server’s prefix cache. Stop the example server first. This command uses a separate settings directory. To test profiles there, recreate the alias and profiles in that server’s dashboard.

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
