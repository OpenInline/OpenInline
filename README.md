<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/OpenInline/OpenInline/main/assets/openinline-dark.png">
    <img src="assets/openinline-light.png" width="100%" alt="OpenInline — Fast, local autocomplete for VS Code. Built for Go.">
  </picture>
</h1>
<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline"><img alt="Install from the VS Code Marketplace" src="https://img.shields.io/badge/Marketplace-Install-2477bd"></a>
  <a href="https://github.com/OpenInline/OpenInline/releases"><img alt="Latest GitHub preview" src="https://img.shields.io/github/v/release/OpenInline/OpenInline?include_prereleases&amp;label=Preview&amp;color=94621a"></a>
  <a href="https://github.com/OpenInline/OpenInline/actions/workflows/ci.yml"><img alt="Extension checks on main" src="https://github.com/OpenInline/OpenInline/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-16876f">
  <img alt="VS Code 1.96 or later" src="https://img.shields.io/badge/VS_Code-1.96%2B-2477bd">
</p>
<p align="center">
  <a href="https://docs.openinline.dev/">Documentation</a> ·
  <a href="#get-started">Get started</a> ·
  <a href="#performance">Performance</a> ·
  <a href="https://docs.openinline.dev/configuration/reference/">Settings</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="https://docs.openinline.dev/troubleshooting/">Troubleshooting</a>
</p>

OpenInline suggests Go code as you type in VS Code. A local [fill-in-the-middle (FIM) model](https://docs.openinline.dev/models/) reads the code on both sides of the cursor to finish an expression or fill in a function body. For instruction-following models, choose [OpenAI Responses](https://docs.openinline.dev/providers/responses/) or [Anthropic Messages](https://docs.openinline.dev/providers/anthropic/). [Compare speed, quality and cost](https://docs.openinline.dev/performance/hosted/).

[![Pressing Tab accepts a Go error check and two summary lines in VS Code.](assets/loglens.gif)](https://docs.openinline.dev/performance/#watch-openinline-in-action)

[Watch the session goal demo (1:05)](https://docs.openinline.dev/performance/#watch-openinline-in-action) · [Still image](docs/assets/loglens-poster.png) · Live local suggestions from Go FIM 7B 4-bit on oMLX. GIF at 1.4× speed.

- **[Go context across files](https://docs.openinline.dev/configuration/context/#go-context-across-files).** Type `user.` and OpenInline can use `gopls` or a visible Go file to find the fields on `User`.
- **[Guided completion](https://docs.openinline.dev/configuration/guidance/#complete-with-instructions).** [Set a session goal](https://docs.openinline.dev/configuration/guidance/#session-goal) for one file. Guide one suggestion in any built-in language with **OpenInline: Complete with Instructions**. For guided requests only, save shared conventions in [`.openinline.json`](https://docs.openinline.dev/configuration/guidance/#project-guidance).
- **[Accept a portion](https://docs.openinline.dev/configuration/behavior/#accept-a-portion).** Opt in to preview or insert one part of a suggestion at a time. Step back while the rest is visible, or press **Tab** to finish.
- **[Suggestion reuse](https://docs.openinline.dev/performance/measure/#context-and-reuse).** As you type, OpenInline keeps matching suggestions and cancels stale requests. Press **Tab** to accept the full suggestion, [choose just the first Go guard](https://docs.openinline.dev/configuration/behavior/#accept-the-first-go-guard), or press **Esc** to dismiss.
- **[Models by language](https://docs.openinline.dev/configuration/models/#choose-a-model-by-language).** Use a Go specialist for code and a different model for [writing Markdown](https://docs.openinline.dev/performance/markdown/#completion-examples). [See Quick Settings in action](https://docs.openinline.dev/configuration/models/#quick-settings-demos).
- **[Local by default](https://docs.openinline.dev/PRIVACY/).** OpenInline requires no account and collects no telemetry. You choose the server and model.

## Get started

Install the [Marketplace preview](https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline) in desktop VS Code 1.96 or later, or use the terminal.

```sh
code --install-extension nick-rose-gh.openinline --pre-release
```

OpenInline connects to a model server. Start one with either guide below, or [use an existing server](https://docs.openinline.dev/providers/compatible/). One model is enough to get started.

| Setup guide | Example model | API endpoint |
| --- | --- | --- |
| [oMLX on Apple silicon](https://docs.openinline.dev/providers/omlx/) | OpenInline Go FIM 1.5B | `http://127.0.0.1:8000/v1` (default) |
| [llama.cpp on Windows, Linux or macOS](https://docs.openinline.dev/providers/llama-cpp/) | Qwen2.5-Coder 1.5B | `http://127.0.0.1:8080/v1` |

Open a trusted folder in VS Code and use the Command Palette.

1. **Connect.** Run **OpenInline: Open Settings** and check that **Endpoint** matches your server. If it requires a key, run **OpenInline: Set or Clear API Key**.
2. **Choose a default model.** Run **OpenInline: Quick Settings** and select **Default model**. Pick your model, then run **OpenInline: Check Connection**.
3. **Try a suggestion.** Go is enabled by default. Start typing in a saved Go file or [try this short example](https://docs.openinline.dev/getting-started/#4-fill-a-gap). Press **Tab** to accept.

**OpenInline: Guided Setup…** lets you [review performance, privacy and language options](https://docs.openinline.dev/configuration/#guided-setup) even with autocomplete off. You can also check your server’s model list when you save.

**Using more than one language?** Turn on [Markdown](https://docs.openinline.dev/configuration/languages/#markdown) in Quick Settings or [Additional Languages](https://docs.openinline.dev/configuration/languages/#languages-and-file-types) in Guided Setup for Rust, Python, Java, JavaScript and TypeScript. To give Go its own model, open a Go file and choose **Model for go** in Quick Settings.

**Working in Java?** Compare [OpenInline Java FIM 1.5B and 7B](https://docs.openinline.dev/performance/java-fim/). Open a Java file and choose **Model for java** in Quick Settings to keep your default model for other languages.

**Writing in English?** Try [Markdown FIM 1.5B or 7B](https://docs.openinline.dev/performance/markdown/) v0.2.0 for notes and reports. Review suggested facts before accepting.

[Setup walkthrough](https://docs.openinline.dev/getting-started/) · [Configure suggestions](https://docs.openinline.dev/configuration/) · [Install offline](https://docs.openinline.dev/releases/)

## Performance

**Go FIM 1.5B 8-bit** cut the 95th percentile from 457 to 155 ms compared with its base, with one fewer correct suggestion. **7B 4-bit** led by 300 ms and tied 7B 8-bit overall.

| OpenInline Go FIM (fused) | Correct / 107 | Correct ≤250 ms | Median |
| --- | ---: | ---: | ---: |
| 1.5B 8-bit | 47 | 47 | 82.7 ms |
| 7B 4-bit | 65 | 41 | 216.3 ms |
| 7B 8-bit | 65 | 28 | 255.1 ms |

We timed 512 Go gaps and graded 107 with OpenInline 0.11.0, Go FIM v0.3.0 and oMLX 0.8.5 on an M5 Ultra Mac Studio. [Go results and methodology](https://docs.openinline.dev/performance/go-fim/#fresh-requests) · [Hosted model speeds and costs](https://docs.openinline.dev/performance/hosted/) · [Compare extensions](https://docs.openinline.dev/performance/extensions/)

To investigate missing suggestions, enable `openInline.metrics` and open **OpenInline: Show Performance Dashboard**. [Recent Activity](https://docs.openinline.dev/performance/measure/#recent-activity) shows the last 10 attempts by default, including timeouts and suppressed suggestions.

Try `openInline.resumePartialCompletions` to pick up a suggestion after moving within a file. For a suggestion you left in another tab, try `openInline.crossEditorCache`. [Economy Mode](https://docs.openinline.dev/performance/measure/#economy-mode) increases the cache limits and reduces automatic requests. [See the reuse benchmarks](https://docs.openinline.dev/performance/reuse/) or [compare models on your setup](https://docs.openinline.dev/performance/measure/).

## Privacy

Your server receives text around the cursor, including unsaved edits, and may log requests. Go definitions are enabled by default. [Definitions for additional languages](https://docs.openinline.dev/configuration/context/#definitions-for-additional-languages) are opt-in. Turn off both `openInline.definitions` and `openInline.additionalDefinitions` to keep code context in the current file. Remote HTTPS requires explicit permission. [Privacy and exclusions](https://docs.openinline.dev/PRIVACY/)

## FAQ

**Can I work offline?** Yes. Install OpenInline, the server and the model locally before disconnecting.

**Can I use it at work?** OpenInline is MIT licensed. All three models in the performance table use Apache 2.0. Commercial use of Qwen2.5-Coder 3B requires a separate license. Check [model terms](https://docs.openinline.dev/models/#model-licenses) and your employer’s policies.

**Can I keep using GitHub Copilot?** Yes. Keep chat enabled. If suggestions compete, disable one provider’s inline completions for Go.

**How much memory do I need?** In our 512-gap Go test, oMLX peaked at 3.32 GB with OpenInline Go FIM 1.5B 8-bit, 5.97 GB with 7B 4-bit and 9.67 GB with 7B 8-bit. [Compare disk space and server memory](https://docs.openinline.dev/providers/#how-much-memory-do-i-need) or [see full benchmarks for more models](https://docs.openinline.dev/performance/#benchmark-highlights).

[Full FAQ](https://docs.openinline.dev/faq/) · [Troubleshooting](https://docs.openinline.dev/troubleshooting/)

[Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/OpenInline/OpenInline/issues/new/choose) · [Security](SECURITY.md) · [MIT license](LICENSE)
