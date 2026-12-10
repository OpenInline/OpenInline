# Run oMLX on Apple silicon

Install [oMLX](https://github.com/jundot/omlx) with its command-line tools and the [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/en/guides/cli). Confirm `omlx serve --help` and `hf --help` work. If you already have an oMLX server, use its existing API base and skip the launch step.

## Choose a checkpoint

Start with **Qwen2.5-Coder 3B Base 8-bit**. On our [512 Go gaps](../performance/results.md#openinline-011-preview), it returned suggestions faster than BF16 at the median and matched a similar number of references. The 4-bit download saved memory but matched only 77 references.

| Checkpoint | Weight files | Peak server memory | Matches after `gofmt` |
| --- | ---: | ---: | ---: |
| Official BF16 | 6.17 GB | 7.80 GB | 238/512 |
| MLX Community Q8 | 3.28 GB | 4.81 GB | 243/512 |
| MLX Community Q4 | 1.74 GB | 3.39 GB | 77/512 |

These measurements come from OpenInline 0.1.1 with the server’s prefix cache off. We sampled memory during startup, warm-up and the first 64 gaps. The process footprint includes the loaded weights. Leave room for macOS, VS Code and other apps. Longer prompts and additional models can increase memory use.

## Prepare the model directory

Download the [8-bit model](https://huggingface.co/mlx-community/Qwen2.5-Coder-3B-8bit) into its own folder. Pass the parent directory to `--model-dir`.

```sh
hf download mlx-community/Qwen2.5-Coder-3B-8bit --local-dir "$HOME/Models/Qwen2.5-Coder-3B-8bit"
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

If authentication is enabled, [save the server key](index.md#authentication). Run **OpenInline: Select Model**, choose the downloaded model and [try the Go example](../getting-started/index.md#4-fill-a-gap).

## Prompt caching

For one editor that sends a different prompt on most keystrokes, try disabling the server’s prefix cache. Stop the example server first. Use a separate base path because oMLX 0.8.5 saves these options.

```sh
omlx serve --base-path "$HOME/.openinline-omlx-editor" --model-dir "$HOME/Models" \
  --host 127.0.0.1 --port 8000 --max-concurrent-requests 1 --no-cache
```

On 512 Go gaps with one request slot, median completion time fell from 263 ms with a 2 GB SSD cache to 189 ms with caching off. When we revisited identical prompts across four files, the SSD cache returned the first text in 48 ms instead of 109 ms. [Compare the server runs](../performance/results.md#server-comparison).

`--no-cache` disables oMLX’s paged cache, which can store prompt state on disk. [OpenInline can still reuse suggestions](../performance/index.md#context-and-reuse) in memory.

To switch back, stop the test server and restart the original command. If other clients share your server, keep enough request slots for them. Raising the limit from one to eight had little effect on a single client.

## Speculative decoding

oMLX 0.8.5 can [copy tokens from earlier in the prompt](https://github.com/jundot/omlx/blob/f7a8136f5166d33813c5a663e4cd8fbfc7806c01/omlx/patches/mlx_lm_mtp/context_copy.py) to propose a continuation in supported Lightning MTP and DFlash configurations. The model checks those tokens before returning them.

Qwen2.5-Coder 3B Base has no built-in multi-token prediction (MTP) head. This oMLX build has no standalone context-copy switch for it. Our oMLX tests used ordinary decoding. For n-gram drafting with this model family, see the [llama.cpp setup](llama-cpp.md#optional-server-tuning).
