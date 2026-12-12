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

OpenInline suggests Go code as you type in VS Code. A local [fill-in-the-middle (FIM) model](https://docs.openinline.dev/models/) reads the code on both sides of the cursor to finish an expression or fill in a function body. An optional [Responses API mode](https://docs.openinline.dev/providers/compatible/#responses-api-mode) supports instruction-following models.

![OpenInline suggests DisplayName from user.go, completes a Go loop on Tab and opens the performance dashboard.](assets/openinline-demo.gif)

*Recorded in VS Code with [Qwen2.5-Coder 3B Base](https://docs.openinline.dev/models/#model-licenses) (research license) on oMLX. Playback is paced for readability.* [Still image](assets/completion.png)

- **[Go context across files](https://docs.openinline.dev/configuration/#go-context-across-files).** Type `user.` and OpenInline can use `gopls` or a visible Go file to find the fields on `User`.
- **[Guided completion](https://docs.openinline.dev/configuration/#complete-with-instructions).** Ask for one Go or Markdown suggestion with **OpenInline: Complete with Instructions**. For guided requests only, save shared conventions in [`.openinline.json`](https://docs.openinline.dev/configuration/#project-guidance).
- **[Suggestion reuse](https://docs.openinline.dev/performance/#context-and-reuse).** As you type, OpenInline keeps matching suggestions and cancels stale requests. Press **Tab** to accept the full suggestion, [choose just the first Go guard](https://docs.openinline.dev/configuration/#accept-the-first-go-guard), or press **Esc** to dismiss.
- **[Local by default](https://docs.openinline.dev/PRIVACY/).** OpenInline requires no account and collects no telemetry. You choose the server and model.

Go is enabled by default. Click **OpenInline** in the status bar to [switch models](https://docs.openinline.dev/configuration/#quick-settings) or turn on [Markdown](https://docs.openinline.dev/configuration/#markdown) for [short suggestions in documentation, notes and reports](https://docs.openinline.dev/performance/markdown/#completion-examples). [Additional languages](https://docs.openinline.dev/configuration/#languages-and-file-types) include TypeScript, JavaScript, Python and Java.

## Get started

Install the [Marketplace preview](https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline) in desktop VS Code 1.96 or later. You can also install it from the terminal.

```sh
code --install-extension nick-rose-gh.openinline --pre-release
```

1. Start a server with a FIM-compatible model. For Qwen2.5-Coder 1.5B Base ([Apache 2.0](https://docs.openinline.dev/models/#model-licenses)), follow the [oMLX guide for Apple silicon](https://docs.openinline.dev/providers/omlx/) or the [llama.cpp guide](https://docs.openinline.dev/providers/llama-cpp/). You can also use a [compatible text completion server](https://docs.openinline.dev/providers/compatible/).
2. Run **OpenInline: Open Settings** and enter the API base URL, including `/v1`. If needed, run **OpenInline: Set or Clear API Key**. Use **OpenInline: Select Model**, then **OpenInline: Check Connection** to confirm the server lists your model.
3. Open a saved Go file in a trusted workspace and start typing. For a manual suggestion, run **OpenInline: Trigger Completion**.

[Try the first completion example](https://docs.openinline.dev/getting-started/#4-fill-a-gap) · [Configure suggestions](https://docs.openinline.dev/configuration/) · [Install offline](https://docs.openinline.dev/releases/)

## Performance

We timed eight MLX checkpoints on 512 Go gaps from 119 repositories. We graded 107 gaps, accepting alternative solutions that passed the tests. These warm oMLX requests ran outside VS Code on an M5 Ultra Mac Studio.

| Qwen2.5-Coder | Correct on 107 | Correct within 250 ms | Median completion |
| --- | ---: | ---: | ---: |
| 1.5B 8-bit | 48 | 44 | 158 ms |
| 7B 4-bit | 56 | 15 | 271 ms |
| 14B 4-bit | 63 | 2 | 456 ms |

The 1.5B model delivered the most correct suggestions within 250 ms. [Compare all eight checkpoints](https://docs.openinline.dev/performance/results/#go-correctness-and-latency) or [compare OpenInline, Continue, Twinny and llama.vscode](https://docs.openinline.dev/performance/extensions/).

In a VS Code test, we cancelled 48 completions during Go definition lookup. All 48 reached the server on 0.5.2 and none on 0.6.0. [See latency, CPU and memory results](https://docs.openinline.dev/performance/editor/) or [measure your setup](https://docs.openinline.dev/performance/) by enabling `openInline.metrics` and running **OpenInline: Show Performance Dashboard**.

## Privacy

Your server receives text around the cursor, including unsaved edits, and may log requests. For Go, OpenInline can include declarations from up to two related files. Set `openInline.definitions` to `false` for current-file context only. Remote HTTPS requires explicit permission. [Privacy and exclusions](https://docs.openinline.dev/PRIVACY/)

## FAQ

**Can I work offline?** Yes. Install OpenInline, the server and the model locally before disconnecting.

**Can I use it at work?** OpenInline is MIT licensed. All three models in the performance table use Apache 2.0. Commercial use of Qwen2.5-Coder 3B requires a separate license. Check [model terms](https://docs.openinline.dev/models/#model-licenses) and your employer’s policies.

**Can I keep using GitHub Copilot?** Yes. Keep chat enabled. If suggestions compete, disable one provider’s inline completions for Go.

**How much memory do I need?** In our 512-gap Go test, oMLX peaked at 3.32 GB with Qwen2.5-Coder 1.5B 8-bit and 5.95 GB with 7B 4-bit. [Compare disk space and server memory](https://docs.openinline.dev/providers/#how-much-memory-do-i-need) or [see full benchmarks for more models](https://docs.openinline.dev/performance/results/#go-correctness-and-latency).

[Full FAQ](https://docs.openinline.dev/faq/) · [Troubleshooting](https://docs.openinline.dev/troubleshooting/)

[Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/OpenInline/OpenInline/issues/new/choose) · [Security](SECURITY.md) · [MIT license](LICENSE)
