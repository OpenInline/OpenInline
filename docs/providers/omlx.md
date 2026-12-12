# Run oMLX on Apple silicon

Install [oMLX](https://github.com/jundot/omlx) with its command-line tools and the [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/en/guides/cli). Confirm `omlx serve --help` and `hf --help` work. If you already have an oMLX server, use its existing API base and skip the launch step.

## Choose a checkpoint

For Go, start with [OpenInline Go FIM 1.5B, MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit). This **fused** model already includes the Go tuning. It uses the default `qwen` template and took 83 ms at the median in our [512-gap Go benchmark](../performance/go-fim.md).

Already running the community Qwen2.5-Coder 1.5B 8-bit base? You can [add the 7.5 MB LoRA](#use-the-lora-with-an-existing-base) instead. Choose one approach. **Do not attach the Go adapter to the fused model.**

## Prepare the model directory

Download the standalone model into its own folder. Pass the parent directory to `--model-dir`.

```sh
hf download OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit --revision v0.1.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit"
```

### Optional alternatives

For general code and writing, or to use the separate LoRA, download the [unadapted 1.5B base](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit).

```sh
hf download mlx-community/Qwen2.5-Coder-1.5B-8bit --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-8bit"
```

If you want a [separate model for Markdown](../configuration/index.md#use-a-different-model-for-writing), download [7B Base 4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-4bit) alongside your chosen 1.5B model. The same server can serve both folders.

```sh
hf download mlx-community/Qwen2.5-Coder-7B-4bit --local-dir "$HOME/Models/Qwen2.5-Coder-7B-4bit"
```

## Launch and connect

```sh
omlx serve --base-path "$HOME/.openinline-omlx" --model-dir "$HOME/Models" --host 127.0.0.1 --port 8000
```

Leave the server running. OpenInline already uses this endpoint and template by default. If you changed them, update your User Settings.

```json
{
  "openInline.endpoint": "http://127.0.0.1:8000/v1",
  "openInline.template": "qwen"
}
```

If authentication is enabled, [save the server key](index.md#authentication). Run **OpenInline: Select Model** and choose the ID your server lists. For the standalone download above, look for `Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit`. Run **OpenInline: Check Connection** and [try the Go example](../getting-started/index.md#4-fill-a-gap).

## Use the LoRA with an existing base

A [LoRA adapter](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA) adds the Go tuning when the server loads the base model. Use the unadapted **Qwen2.5-Coder 1.5B Base**. We tested the community 8-bit download above. If your model directory differs, replace `$HOME/Models` in the command.

```sh
hf download OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA --revision v0.1.0 \
  --local-dir "$HOME/Models/Qwen2.5-Coder-1.5B-Go-FIM-LoRA"
```

1. Place the adapter folder alongside the base model folder. It should contain `adapter_config.json` and `adapter_model.safetensors`.
2. In oMLX 0.8.5, open **Advanced Settings** for the base model. Under **LoRA Adapter**, select the Go adapter, save and reload the model.
3. In VS Code, run **OpenInline: Select Model** and select the **base model’s ID**. Try the [Go example](../getting-started/index.md#4-fill-a-gap).

The adapter applies to every request for that model, including requests from other clients. To return to the original weights, choose **None** under **LoRA Adapter** and reload. To use a different model for writing, set [Markdown Model](../configuration/index.md#use-a-different-model-for-writing) to a separate model on the same server.

## Prompt caching

For one editor that sends a different prompt on most keystrokes, try disabling the server’s prefix cache. Stop the example server first. Use a separate base path because oMLX 0.8.5 saves these options.

```sh
omlx serve --base-path "$HOME/.openinline-omlx-editor" --model-dir "$HOME/Models" \
  --host 127.0.0.1 --port 8000 --max-concurrent-requests 1 --no-cache
```

We tested caching separately on the research-licensed Qwen2.5-Coder 3B with one slot and 512 Go gaps. Median completion time fell from 263 ms with a 2 GB SSD cache to 189 ms with caching off. When we revisited identical prompts across four files, the SSD cache returned the first text in 48 ms instead of 109 ms. [Compare the server runs](../performance/results.md#server-comparison).

`--no-cache` disables oMLX’s paged cache, which can store prompt state on disk. [OpenInline can still reuse suggestions](../performance/index.md#context-and-reuse) in memory.

To switch back, stop the test server and restart the original command. If other clients share your server, keep enough request slots for them. Raising the limit from one to eight had little effect on a single client.

## Burst Decode for short suggestions

If this server mainly handles autocomplete, try **Burst Decode → Off** in oMLX’s server settings. In the tested build, Balanced lets the server group up to about 100 ms of decoding work for a single request. A shorter burst lets OpenInline see the next chunk and stop generation sooner.

| Qwen2.5-Coder Base | Median Go insertion, Balanced → Off | Correct within 250 ms, Balanced → Off |
| --- | ---: | ---: |
| 1.5B 8-bit | 161 → 106 ms | 44 → 48 of 107 |
| 7B 4-bit | 287 → 250 ms | 15 → 30 of 107 |

Each model returned identical text in all three modes tested (Balanced, Light and Off), on 107 Go gaps and 24 additional-language gaps. For a server shared with chat or batch jobs, measure those workloads before changing its setting. [All timings and setup](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.5#omlx-burst-decode)

## Speculative decoding

oMLX 0.8.5 can [copy tokens from earlier in the prompt](https://github.com/jundot/omlx/blob/f7a8136f5166d33813c5a663e4cd8fbfc7806c01/omlx/patches/mlx_lm_mtp/context_copy.py) to propose a continuation in supported Lightning MTP and DFlash configurations. The model checks those tokens before returning them.

Qwen2.5-Coder 1.5B Base has no built-in multi-token prediction (MTP) head. This oMLX build has no standalone context-copy switch for it. Our oMLX tests used ordinary decoding. For n-gram drafting with this model family, see the [llama.cpp setup](llama-cpp.md#optional-server-tuning).
