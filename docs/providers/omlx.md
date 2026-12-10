# Run oMLX on Apple silicon

Install [oMLX](https://github.com/jundot/omlx) with its command-line tools and the [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/en/guides/cli). Confirm `omlx serve --help` and `hf --help` work. If you already have an oMLX server, use its existing API base and skip the launch step.

## Prepare the model directory

Download [MLX Community’s 8-bit Qwen2.5-Coder 3B Base](https://huggingface.co/mlx-community/Qwen2.5-Coder-3B-8bit) into a dedicated subdirectory. The parent directory is what you pass to the server.

```sh
hf download mlx-community/Qwen2.5-Coder-3B-8bit --local-dir "$HOME/Models/Qwen2.5-Coder-3B-8bit"
```

## Launch and connect

```sh
omlx serve --base-path "$HOME/.openinline-omlx" --model-dir "$HOME/Models" --host 127.0.0.1 --port 8000
```

Leave the server running. The extension defaults match this address and model family. If switching from another setup, merge these values into User Settings.

```json
{
  "openInline.endpoint": "http://127.0.0.1:8000/v1",
  "openInline.template": "qwen"
}
```

If authentication is enabled, [save the server key](index.md#authentication). Run **OpenInline: Select Model** and select the downloaded base model by its reported ID. A folder name alone doesn’t configure OpenInline. [Test generation](../getting-started/index.md#4-fill-a-gap) once the model is ready.
