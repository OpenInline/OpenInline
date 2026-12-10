<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nick-rose-gh/OpenInline/main/assets/openinline-dark.png">
    <img src="assets/openinline-light.png" width="100%" alt="OpenInline — Fast, local autocomplete for VS Code. Built for Go.">
  </picture>
</h1>
<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline"><img alt="Install from the VS Code Marketplace" src="https://img.shields.io/badge/Marketplace-Install-2477bd"></a>
  <a href="https://github.com/nick-rose-gh/OpenInline/releases"><img alt="Latest GitHub preview" src="https://img.shields.io/github/v/release/nick-rose-gh/OpenInline?include_prereleases&amp;label=Preview&amp;color=94621a"></a>
  <a href="https://github.com/nick-rose-gh/OpenInline/actions/workflows/ci.yml"><img alt="Extension checks on main" src="https://github.com/nick-rose-gh/OpenInline/actions/workflows/ci.yml/badge.svg?branch=main"></a>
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

OpenInline suggests Go code as you type in VS Code. A local [fill-in-the-middle (FIM) model](https://docs.openinline.dev/models/) reads the code on both sides of the cursor to finish an expression or fill in a function body.

![OpenInline suggests DisplayName from user.go, completes a Go loop on Tab and opens the performance dashboard.](assets/openinline-demo.gif)

*Recorded in VS Code with Qwen2.5-Coder 3B Base on oMLX. Playback is paced for readability.* [Still image](assets/completion.png)

- **[Go context across files](https://docs.openinline.dev/configuration/#go-context-across-files).** Type `user.` and OpenInline can use `gopls` or a visible Go file to find the fields on `User`.
- **[Suggestion reuse](https://docs.openinline.dev/performance/#context-and-reuse).** As you type, OpenInline keeps matching suggestions and cancels stale requests. Press **Tab** to accept or **Esc** to dismiss.
- **[Local by default](https://docs.openinline.dev/PRIVACY/).** OpenInline requires no account and collects no telemetry. You choose the server and model.

Go is enabled by default. [Enable additional languages](https://docs.openinline.dev/configuration/#languages-and-file-types) for TypeScript, JavaScript (including Node.js), Python, Java and more.

## Get started

Install the [Marketplace preview](https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline) in desktop VS Code 1.96 or later. You can also install it from the terminal.

```sh
code --install-extension nick-rose-gh.openinline --pre-release
```

1. Start a model server. For Qwen2.5-Coder 3B Base, follow the [oMLX guide for Apple silicon](https://docs.openinline.dev/providers/omlx/) or the [llama.cpp guide](https://docs.openinline.dev/providers/llama-cpp/). You can also use a [compatible text completion server](https://docs.openinline.dev/providers/compatible/).
2. Run **OpenInline: Open Settings** and enter the API base URL, including `/v1`. If needed, run **OpenInline: Set or Clear API Key**. Use **OpenInline: Select Model**, then **OpenInline: Check Connection** to confirm the server lists your model.
3. Open a saved Go file in a trusted workspace and start typing. For a manual suggestion, run **OpenInline: Trigger Completion**.

[Try the first completion example](https://docs.openinline.dev/getting-started/#4-fill-a-gap) · [Configure suggestions](https://docs.openinline.dev/configuration/) · [Install offline](https://docs.openinline.dev/releases/)

## Performance

We tested OpenInline 0.2.0 with Qwen2.5-Coder 3B Base on 512 Go gaps from 119 repositories. The tests ran on an M5 Ultra Mac Studio with 256 GB of memory.

| Server | Median | p95 | Matched after `gofmt` |
| --- | ---: | ---: | ---: |
| oMLX 8-bit | 189.0 ms | 762.1 ms | 242/512 |
| llama.cpp Q8_0 with n-grams | 225.0 ms | 561.5 ms | 247/512 |

Timings exclude prompt construction and rendering. Both servers ran with their extra prompt caches off. [Results and methodology](https://docs.openinline.dev/performance/results/)

To [measure your setup](https://docs.openinline.dev/performance/), enable `openInline.metrics` and run **OpenInline: Show Performance Dashboard**.

## Privacy

Your server receives code around the cursor, including unsaved edits, and may log requests. For Go, OpenInline can include declarations from up to two related files. Set `openInline.definitions` to `false` for current-file context only. Remote HTTPS requires explicit permission. [Privacy and exclusions](https://docs.openinline.dev/PRIVACY/)

## FAQ

**Can I work offline?** Yes. Install OpenInline, the server and the model locally before disconnecting.

**Can I keep using GitHub Copilot?** Yes. Keep chat enabled. If suggestions compete, disable one provider’s inline completions for Go.

**How much memory do I need?** Our [Q8 tests](https://docs.openinline.dev/providers/#how-much-memory-do-i-need) measured roughly 4–5 GB for the server with extra prompt caching off. Leave room for VS Code, your OS and longer prompts.

[Full FAQ](https://docs.openinline.dev/faq/) · [Troubleshooting](https://docs.openinline.dev/troubleshooting/)

[Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/nick-rose-gh/OpenInline/issues/new/choose) · [Security](SECURITY.md) · [MIT license](LICENSE)
