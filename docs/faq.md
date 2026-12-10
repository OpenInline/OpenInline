# Frequently asked questions (FAQ)

## Getting started

### Can I work offline?

Yes. Install OpenInline, a local server and a model before going offline. Start the server whenever you want suggestions. You can also [install the extension from a VSIX](releases.md#verify-a-downloaded-vsix).

### Do I need a Mac with Apple silicon?

No. OpenInline runs in desktop VS Code on Windows, Linux and macOS. The [llama.cpp guide](providers/llama-cpp.md) is a good place to start on all three. The [oMLX guide](providers/omlx.md) is for Macs with Apple silicon.

### Does OpenInline download or manage models?

No. Your server loads and runs the model. **OpenInline: Select Model** lists the models your server reports. If the server lacks a model list, [enter the model ID manually](getting-started/index.md#3-connect-vs-code).

### How much memory do I need?

In our Qwen2.5-Coder 3B tests with extra prompt caching off, llama.cpp peaked at 3.78 GB RSS and oMLX at 4.84 GB physical footprint. These are different measures of server memory. See [how to budget for your setup](providers/index.md#how-much-memory-do-i-need) before choosing a model.

## Servers and models

### Can I use Ollama, LM Studio or another existing server?

Check that your setup accepts raw text prompts at `POST /v1/completions`, preserves the model’s fill-in-the-middle markers and returns `choices[0].text`. See the [Ollama](https://docs.ollama.com/api/openai-compatibility) or [LM Studio](https://lmstudio.ai/docs/developer/openai-compat/completions) API documentation and try the [Go example](getting-started/index.md#4-fill-a-gap). A successful connection check only confirms model discovery.

### Why use a base model?

The example base model learned to fill gaps between a prefix and suffix. A chat template can make the model explain the code or wrap it in Markdown. For other models, check their [fill-in-the-middle (FIM) format](models/index.md#match-the-template) and make sure the server preserves it.

### Which model and quantization should I choose?

Start with Qwen2.5-Coder 3B Base in Q8_0 for llama.cpp or 8-bit for oMLX. In our [oMLX comparison](providers/omlx.md#choose-a-checkpoint), 8-bit was faster than BF16 at the median and matched a similar number of Go references. The 4-bit checkpoint used less memory but matched far fewer.

### Does OpenInline support speculative decoding?

Yes, if your server handles drafting and verification and returns [standard text completions](providers/compatible.md#api-contract). There’s no extension setting to change. We tested [n-gram drafting in llama.cpp](providers/llama-cpp.md#optional-server-tuning) and measured its [effect on latency](performance/results.md#llamacpp-drafting-and-memory).

## Using VS Code

### Can I keep using GitHub Copilot or another assistant?

Yes. Keep chat enabled. If suggestions compete, disable inline completions in one provider for the languages where they overlap. Leave VS Code’s `editor.inlineSuggest.enabled` on so [OpenInline can show suggestions](troubleshooting/index.md#enabled-but-no-suggestion).

### Can I trigger suggestions manually?

Yes. Run **OpenInline: Trigger Completion**. For [manual requests only](configuration/index.md#automatic-or-manual), turn off `openInline.autoTrigger` and leave `openInline.enabled` on. You can also [assign a keyboard shortcut](configuration/index.md#keyboard-shortcuts).

### Does OpenInline support languages other than Go?

Yes. Enable `openInline.additionalLanguages` for TypeScript, JavaScript (including Node.js), JSX, TSX, Python and Java. You can [add other language IDs](configuration/index.md#languages-and-file-types) with generic completion rules. Only Go uses declarations from related files.

### Can I use a different model for each language?

No. All enabled languages [share one endpoint, model, key and prompt format](providers/index.md). Selecting another model changes it for every enabled language.

## Privacy and remote work

### Does my code leave my computer?

With a local workspace and a local server, OpenInline sends code to that server on your machine. Requests can include unsaved edits and declarations from up to two related Go files. Your server may log requests. Review [what gets sent and how to exclude files](PRIVACY.md#which-files-can-contribute-code).

### Can I use SSH, WSL or Dev Containers?

Yes. The server must be reachable from the VS Code workspace extension host. For example, in an SSH workspace, `127.0.0.1` points to the remote machine. Check where any tunnel forwards requests. A [non-loopback endpoint](providers/compatible.md#allow-a-remote-endpoint) requires HTTPS and explicit permission.
