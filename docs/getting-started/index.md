# Your first completion

This walkthrough uses desktop VS Code 1.96 or later, a folder you trust and a local server running a [fill-in-the-middle (FIM) model](../models/index.md). For an instruction-following model on a local or hosted server, see [Responses API mode](../providers/compatible.md#responses-api-mode).

## 1. Install the preview

Open [OpenInline in the Marketplace](https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline) and choose the pre-release version. You can also use the VS Code CLI.

```sh
code --install-extension nick-rose-gh.openinline --pre-release
```

For an offline install, [download and verify the VSIX](../releases.md#verify-a-downloaded-vsix), run **Extensions: Install from VSIX…** in the Command Palette and select the file. Download the server and model before going offline too.

## 2. Start a server

Before downloading a model, [compare server options and memory use](../providers/index.md) and check the [model license](../models/index.md#model-licenses).

- **New to local models?** Follow the [llama.cpp setup](../providers/llama-cpp.md) to download one model and give it the short name `coder`.
- **Using Apple silicon?** The [oMLX setup](../providers/omlx.md) uses OpenInline Go FIM 1.5B, a single 8-bit download tuned for Go.
- **Already serving a model?** Check the [FIM template](../models/index.md#match-the-template) and [server API requirements](../providers/compatible.md).

## 3. Connect VS Code

Open a trusted folder. Use ++ctrl+shift+p++ (macOS ++cmd+shift+p++) to open the Command Palette.

1. Run **OpenInline: Open Settings**. In **User** settings, check **Endpoint**. The oMLX example uses the default `http://127.0.0.1:8000/v1`. The llama.cpp example uses `http://127.0.0.1:8080/v1`. For other servers, include `/v1` and leave off `/completions`.
2. If your server requires a key, run **OpenInline: Set or Clear API Key** for this address.
3. Run **OpenInline: Quick Settings** and choose **Default model**. Pick the ID your server lists, such as `coder` for the llama.cpp example. **OpenInline: Select Model** opens the same picker. Both examples use the default `qwen` template.
4. Run **OpenInline: Check Connection**. A listed model confirms discovery works. The next step tests generation.

If your server has no `/models` route, skip model selection and the connection check. Enter the exact ID in `openInline.model` instead.

## 4. Fill a gap

Save this sample as `sum.go` inside the folder. The incomplete expression is intentional.

```go
package demo

func Sum(a, b int) int {
    return a +
}
```

Place the cursor immediately after `+` and run **OpenInline: Trigger Completion**. Look for a suggestion such as ` b`. Press ++tab++ to insert it or ++esc++ to dismiss it. The actual answer depends on your model.

![The proposed b appears in gray after the plus sign.](../assets/completion.png)

**No suggestion?** Run **OpenInline: Run Diagnostics** with the file open and check [status messages and connection failures](../troubleshooting/index.md).

## 5. Explore optional settings

Run **OpenInline: Guided Setup…** to [review optional settings](../configuration/index.md#guided-setup) for reuse, Go context, languages and session metrics. You can leave **Autocomplete** off and skip any step. At review, choose **Apply changes** to save or **Apply and check connection** to also verify your model selections against the server’s list.

Go works with the default model. For writing, turn on **Markdown** in Quick Settings. You can keep the same model or [choose a separate writing model](../configuration/index.md#use-a-different-model-for-writing). For Rust, Python, Java, TypeScript, JavaScript, JSX and TSX, turn on [Additional Languages](../configuration/index.md#languages-and-file-types). You can use the same model for all of them.

If your server offers several models, open a file and [choose a model for that language](../configuration/index.md#choose-a-model-by-language). For example, choose **Model for go** to use OpenInline Go FIM for Go while other enabled languages keep the default. Hover over **OpenInline** in the status bar to see which model the file will use.
