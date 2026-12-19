# Frequently asked questions (FAQ)

## Getting started

### Can I work offline?

Yes. Install OpenInline, a local server and a model before going offline. Start the server whenever you want suggestions. You can also [install the extension from a VSIX](releases.md#verify-a-downloaded-vsix).

### Do I need a Mac with Apple silicon?

No. OpenInline runs in desktop VS Code on Windows, Linux and macOS. The [llama.cpp guide](providers/llama-cpp.md) is a good place to start on all three. The [oMLX guide](providers/omlx.md) is for Macs with Apple silicon.

### Does OpenInline download or manage models?

No. Your server loads and runs the model. **OpenInline: Select Model** lists the models your server reports. If the server lacks a model list, [enter the model ID manually](getting-started/index.md#3-connect-vs-code).

### How much memory do I need?

For a small Go setup, allow about 3.3 GB for the oMLX server running Go FIM 1.5B 8-bit, plus room for your editor and OS. [Compare server memory and download sizes](providers/index.md#how-much-memory-do-i-need) before choosing a larger model or keeping two loaded.

## Servers and models

### Can I use OpenInline at work?

OpenInline is MIT licensed. For commercial use, the Apache 2.0 options include Qwen2.5-Coder 1.5B and 7B Base and IBM Granite 3B Code Base. Qwen2.5-Coder **3B** requires a separate commercial license. Check the [model terms](models/index.md#model-licenses) and your organization’s rules for source code.

### Can I use Ollama, LM Studio or another existing server?

Check whether [Ollama](https://docs.ollama.com/api/openai-compatibility) or [LM Studio](https://lmstudio.ai/docs/developer/openai-compat/completions) can serve your model through [raw text completions](providers/compatible.md#api-contract) or the [Responses API](providers/responses.md). **Check Connection** only lists models. Try [a real completion](getting-started/index.md#4-fill-a-gap) to verify generation.

<a id="why-use-a-base-model"></a>

<a id="why-does-openinline-need-a-fill-in-the-middle-model"></a>

### Why use a fill-in-the-middle model for local autocomplete?

A FIM model sees both sides of the cursor. If the closing brace is already in your file, the model can see where to stop. [Match the template](models/index.md#match-the-template) to the model. For instruction-following models, try [Responses API mode](providers/responses.md) or [Anthropic Messages](providers/anthropic.md).

### Which model and quantization should I choose?

For Go, start with [Go FIM 1.5B 8-bit on oMLX](providers/omlx.md) or [Qwen2.5-Coder 1.5B Q8_0 on llama.cpp](providers/llama-cpp.md). [Compare models by language](performance/index.md#choose-a-model) for Java, Rust, Markdown and mixed projects.

### Can I use GPT or Claude without running a local server?

Yes. Choose [OpenAI Responses](providers/responses.md#hosted-server) or [Anthropic Messages](providers/anthropic.md) and save the provider’s API key. All language models must use that same endpoint and API mode. [Compare speed and cost](performance/hosted.md) before enabling automatic suggestions.

### Can I limit API spending?

[Economy Mode](performance/measure.md#economy-mode) can reduce automatic requests. For more control, [request suggestions manually](#can-i-trigger-suggestions-manually). The [dashboard estimate](performance/measure.md#estimate-session-cost) can be incomplete when a stream stops early. OpenInline does not enforce a spending limit.

### Do I need both the Go model and the LoRA?

No. A standalone fused model already contains the tuning. If you have an unadapted base, you can [load its matching LoRA in oMLX](providers/omlx.md#use-the-lora-with-an-existing-base) instead. In oMLX 0.8.5 the adapter applies to every request for that model.

### Can I use a different model for Markdown?

Yes. Enable **Markdown** in Quick Settings and choose **Markdown model**. The server must offer both models at the same endpoint. [Set up a writing model](configuration/languages.md#use-a-different-model-for-writing).

### Does OpenInline support speculative decoding?

Yes, if your server handles drafting and verification and returns [standard text completions](providers/compatible.md#api-contract). There’s no extension setting to change. We tested [n-gram drafting in llama.cpp](providers/llama-cpp.md#optional-server-tuning) with Qwen2.5-Coder 3B and measured its [effect on latency](performance/results.md#llamacpp-drafting-and-memory).

## Using VS Code

### Can I keep using GitHub Copilot or another assistant?

Yes. Keep chat enabled. If suggestions compete, disable inline completions in one provider for the languages where they overlap. Leave VS Code’s `editor.inlineSuggest.enabled` on so [OpenInline can show suggestions](troubleshooting/index.md#enabled-but-no-suggestion).

### Can I trigger suggestions manually?

Yes. Run **OpenInline: Trigger Completion**. For [manual requests only](configuration/behavior.md#automatic-or-manual), turn off `openInline.autoTrigger` and leave `openInline.enabled` on. You can also [assign a keyboard shortcut](configuration/commands.md#keyboard-shortcuts).

### Does OpenInline support languages other than Go?

Yes. Enable **Markdown** for writing or turn on **Code** and **Additional Languages** for Rust, Java, Python, JavaScript, TypeScript, JSX and TSX. [Check file types and add more languages](configuration/languages.md).

### Can I use a different model for each language?

Yes. [Map VS Code language IDs to model IDs](configuration/models.md#choose-a-model-by-language) in `openInline.languageModels`. Set `openInline.model` for the remaining languages. Two standalone models on the [same server](providers/index.md) are enough. No LoRA is required.

## Privacy and remote work

### Does my code leave my computer?

With a local workspace and a local server, OpenInline sends code to that server on your machine. If you enable a remote endpoint, the configured provider receives the text around your cursor. Requests can include unsaved edits and declarations from up to two related files. Your server may log requests. Review [what gets sent and how to exclude files](PRIVACY.md#which-files-can-contribute-code).

### Can I use SSH, WSL or Dev Containers?

Yes. The server must be reachable from the VS Code workspace extension host. For example, in an SSH workspace, `127.0.0.1` points to the remote machine. Check where any tunnel forwards requests. A [non-loopback endpoint](providers/compatible.md#allow-a-remote-endpoint) requires HTTPS and explicit permission.
