# Run oMLX on Apple silicon

Install [oMLX](https://github.com/jundot/omlx) with its command-line tools and the [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/en/guides/cli). Confirm `omlx serve --help` and `hf --help` work. If you already have an oMLX server, use its existing API base and skip the launch step.

## Prepare the model directory

Download [MLX Community’s 8-bit Qwen2.5-Coder 3B Base](https://huggingface.co/mlx-community/Qwen2.5-Coder-3B-8bit) into a dedicated subdirectory. Pass the parent directory to `--model-dir`.

```sh
hf download mlx-community/Qwen2.5-Coder-3B-8bit --local-dir "$HOME/Models/Qwen2.5-Coder-3B-8bit"
```

## Launch and connect

```sh
omlx serve --base-path "$HOME/.openinline-omlx" --model-dir "$HOME/Models" --host 127.0.0.1 --port 8000
```

Leave the server running. The default endpoint and template match this server. You still need to select a model. If switching from another setup, merge these values into User Settings.

```json
{
  "openInline.endpoint": "http://127.0.0.1:8000/v1",
  "openInline.template": "qwen"
}
```

If authentication is enabled, [save the server key](index.md#authentication). Run **OpenInline: Select Model** and select the downloaded base model by its reported ID. [Test generation](../getting-started/index.md#4-fill-a-gap) once the model is ready.
