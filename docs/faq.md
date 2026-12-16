# Frequently asked questions (FAQ)

## Getting started

### Can I work offline?

Yes. Install OpenInline, a local server and a model before going offline. Start the server whenever you want suggestions. You can also [install the extension from a VSIX](releases.md#verify-a-downloaded-vsix).

### Do I need a Mac with Apple silicon?

No. OpenInline runs in desktop VS Code on Windows, Linux and macOS. The [llama.cpp guide](providers/llama-cpp.md) is a good place to start on all three. The [oMLX guide](providers/omlx.md) is for Macs with Apple silicon.

### Does OpenInline download or manage models?

No. Your server loads and runs the model. **OpenInline: Select Model** lists the models your server reports. If the server lacks a model list, [enter the model ID manually](getting-started/index.md#3-connect-vs-code).

### How much memory do I need?

In our 512-gap Go test, oMLX peaked at **3.32 GB** with OpenInline Go FIM 1.5B 8-bit, **5.97 GB** with 7B 4-bit and **9.67 GB** with 7B 8-bit. These figures cover the server alone. Leave room for VS Code, your operating system and other applications.

[Compare disk space and memory for oMLX and llama.cpp](providers/index.md#how-much-memory-do-i-need) or [see the full Go benchmarks for additional models](performance/results.md#go-correctness-and-latency).

## Servers and models

### Can I use OpenInline at work?

OpenInline is MIT licensed. For commercial use, the Apache 2.0 options include Qwen2.5-Coder 1.5B and 7B Base and IBM Granite 3B Code Base. Qwen2.5-Coder **3B** requires a separate commercial license. Check the [model terms](models/index.md#model-licenses) and your organization’s rules for source code.

### Can I use Ollama, LM Studio or another existing server?

For local FIM, check that your setup accepts raw text prompts at `POST /v1/completions`, preserves the model’s fill-in-the-middle markers and returns `choices[0].text`. See the [Ollama](https://docs.ollama.com/api/openai-compatibility) or [LM Studio](https://lmstudio.ai/docs/developer/openai-compat/completions) API documentation and try the [Go example](getting-started/index.md#4-fill-a-gap). A successful connection check confirms model discovery. Servers that implement streaming `POST /responses` can also use [Responses API mode](providers/compatible.md#responses-api-mode).

<a id="why-use-a-base-model"></a>

<a id="why-does-openinline-need-a-fill-in-the-middle-model"></a>

### Why use a fill-in-the-middle model for local autocomplete?

Fill-in-the-middle (FIM) lets a model use the text before and after your cursor to predict what belongs in the gap. For example, if a closing brace is already in the file, the model can see where to stop.

The default local setup uses native FIM. An instruction-following model can instead use [Responses API mode](providers/compatible.md#responses-api-mode). Check the model card for FIM support and [match the prompt template](models/index.md#match-the-template).

### Which model and quantization should I choose?

For Java, [compare Java FIM 1.5B and 7B](performance/java-fim.md) and [choose a model just for Java](configuration/index.md#use-a-java-model).

For Go on Apple silicon, start with [OpenInline Go FIM 1.5B 8-bit](providers/omlx.md) for short pauses while typing. If you can wait 300–400 ms, [7B 4-bit delivered more correct suggestions](performance/go-fim.md#how-long-can-you-wait) in that time. The 7B 8-bit model passed the most cases overall. For llama.cpp, start with [Qwen2.5-Coder 1.5B Base in Q8_0](providers/llama-cpp.md). All use the `qwen` template.

### Do I need both the Go model and the LoRA?

No. The fused model includes the Go tuning. A LoRA is a small set of extra weights you can load with a compatible base model. If you already have a compatible Qwen2.5-Coder base, [attach the separate LoRA in oMLX](providers/omlx.md#use-the-lora-with-an-existing-base) instead. The two setups had [similar latency and correctness](performance/go-fim.md). In oMLX 0.8.5 the adapter applies to every request for that model.

### Can I use a different model for Markdown?

Yes. Turn on **Markdown** in Quick Settings and choose **Markdown model**. OpenInline saves the selection under `markdown` in `openInline.languageModels`. Both models must be available at the same endpoint. [Compare Markdown FIM 1.5B and 7B](performance/markdown.md#writing-quality-across-both-sizes), then follow the [setup example](configuration/index.md#use-a-different-model-for-writing) or [migrate a saved selection](configuration/index.md#migrating-a-markdown-selection).

### Does OpenInline support speculative decoding?

Yes, if your server handles drafting and verification and returns [standard text completions](providers/compatible.md#api-contract). There’s no extension setting to change. We tested [n-gram drafting in llama.cpp](providers/llama-cpp.md#optional-server-tuning) with Qwen2.5-Coder 3B and measured its [effect on latency](performance/results.md#llamacpp-drafting-and-memory).

## Using VS Code

### Can I keep using GitHub Copilot or another assistant?

Yes. Keep chat enabled. If suggestions compete, disable inline completions in one provider for the languages where they overlap. Leave VS Code’s `editor.inlineSuggest.enabled` on so [OpenInline can show suggestions](troubleshooting/index.md#enabled-but-no-suggestion).

### Can I trigger suggestions manually?

Yes. Run **OpenInline: Trigger Completion**. For [manual requests only](configuration/index.md#automatic-or-manual), turn off `openInline.autoTrigger` and leave `openInline.enabled` on. You can also [assign a keyboard shortcut](configuration/index.md#keyboard-shortcuts).

### Does OpenInline support languages other than Go?

Yes. Enable [Markdown](configuration/index.md#markdown) separately for documentation and notes. Enable [Additional Languages](configuration/index.md#languages-and-file-types) for Rust, TypeScript, JavaScript (including Node.js), JSX, TSX, Python and Java. Extra IDs in `openInline.genericLanguages` use generic completion rules. Go definitions are on by default. For the other built-in programming languages, you can [opt into related declarations](configuration/index.md#definitions-for-additional-languages).

### Can I use a different model for each language?

Yes. [Map VS Code language IDs to model IDs](configuration/index.md#choose-a-model-by-language) in `openInline.languageModels`. Set `openInline.model` for the remaining languages. Two standalone models on the [same server](providers/index.md) are enough. No LoRA is required.

## Privacy and remote work

### Does my code leave my computer?

With a local workspace and a local server, OpenInline sends code to that server on your machine. Requests can include unsaved edits and declarations from up to two related files. Your server may log requests. Review [what gets sent and how to exclude files](PRIVACY.md#which-files-can-contribute-code).

### Can I use SSH, WSL or Dev Containers?

Yes. The server must be reachable from the VS Code workspace extension host. For example, in an SSH workspace, `127.0.0.1` points to the remote machine. Check where any tunnel forwards requests. A [non-loopback endpoint](providers/compatible.md#allow-a-remote-endpoint) requires HTTPS and explicit permission.
