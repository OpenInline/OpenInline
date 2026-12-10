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
  <a href="#installation">Install</a> ·
  <a href="#get-started">Get started</a> ·
  <a href="#server-examples">Models and servers</a> ·
  <a href="#performance">Performance</a> ·
  <a href="#settings-reference">Settings</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="https://docs.openinline.dev/">Docs</a>
</p>

OpenInline suggests code as you type using a model running on your machine. A fill-in-the-middle (FIM) model sees the code on both sides of the cursor, so it can complete a line or fill in a function body.

![OpenInline suggests DisplayName from user.go, completes a Go loop on Tab and opens the performance dashboard.](assets/openinline-demo.gif)

*Recorded in VS Code with Qwen2.5-Coder 3B Base on oMLX. Playback is paced for readability.* [Still image](assets/completion.png)

- **Go context across files.** Type `user.` and OpenInline can use `gopls` or a visible sibling file to find the fields on `User`.
- **Responsive suggestions.** OpenInline reuses matching suggestions and cancels stale requests as you type. Press **Tab** to accept or **Esc** to dismiss.
- **Local by default.** Choose your server and model. OpenInline requires no account and collects no telemetry. [Additional languages](#additional-languages) are opt-in.

## Installation

[**Install OpenInline from the VS Code Marketplace**](https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline) or search for `nick-rose-gh.openinline` in the Extensions view. Choose the pre-release version in desktop VS Code 1.96 or later.

To install the preview from a terminal, run

```sh
code --install-extension nick-rose-gh.openinline --pre-release
```

For offline installation, download `openinline.vsix` from [GitHub Releases](https://github.com/nick-rose-gh/OpenInline/releases). Run **Extensions: Install from VSIX…** in the Command Palette and select the file.

## Get started

OpenInline connects to a separate model server. Open a trusted workspace in VS Code to try your first completion.

1. **Start a server.** Choose [llama.cpp](#llamacpp) or [oMLX](#omlx) below. If you already have a compatible server, keep it running.
2. **Connect your model.** Run **OpenInline: Open Settings** and enter the API base URL, including `/v1`. Use **OpenInline: Set or Clear API Key** if required. Then run **OpenInline: Select Model** or set `openInline.model` to the server’s model ID.
3. **Try a completion.** Save the following as `sum.go`. Put the cursor after `+` and run **OpenInline: Trigger Completion**. A typical suggestion is ` b`. Press **Tab** to accept it.

```go
package demo

func Sum(a, b int) int {
    return a +
}
```

If nothing appears, run **OpenInline: Check Connection** and see [Troubleshooting](#troubleshooting).

## Server examples

Choose one of these setups for Qwen2.5-Coder 3B Base. The commands assume you have the [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/en/guides/cli) (`hf`) and your chosen server installed.

### llama.cpp

From a directory outside your project, download [Qwen2.5-Coder 3B Base Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF) (3.3 GB) and start `llama-server`.

```sh
hf download ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF qwen2.5-coder-3b-q8_0.gguf --local-dir .
llama-server -m qwen2.5-coder-3b-q8_0.gguf --alias coder --host 127.0.0.1 --port 8080 -c 8192 -np 1
```

For lower memory use, try `--cache-ram 0`. See [llama.cpp benchmarks](benchmarks/README.md#llamacpp-memory-and-n-gram-drafting) for the trade-offs and optional n-gram drafting.

In VS Code, add these entries to your User Settings.

```json
{
  "openInline.endpoint": "http://127.0.0.1:8080/v1",
  "openInline.model": "coder",
  "openInline.template": "qwen"
}
```

### oMLX

On Apple silicon, we recommend [MLX Community’s 8-bit Qwen2.5-Coder 3B Base](https://huggingface.co/mlx-community/Qwen2.5-Coder-3B-8bit) (3.3 GB). Download it into its own folder under `~/Models`, then start oMLX.

```sh
hf download mlx-community/Qwen2.5-Coder-3B-8bit --local-dir "$HOME/Models/Qwen2.5-Coder-3B-8bit"
omlx serve --base-path "$HOME/.openinline-omlx" --model-dir "$HOME/Models" --host 127.0.0.1 --port 8000
```

Keep the default endpoint and `qwen` template, then run **OpenInline: Select Model**.

Other servers can work if they stream raw FIM completions at `POST /v1/completions` without applying a chat template. OpenInline supports Qwen, StarCoder and [custom templates](#custom-templates).

## Performance

We tested **670 Go completions across 153 repositories** with OpenInline 0.1.1 and the official [Qwen2.5-Coder 3B Base](https://huggingface.co/Qwen/Qwen2.5-Coder-3B) BF16 model on oMLX. Tests ran on an M5 Ultra Mac Studio with 256 GB of memory and no speculative decoding.

| Go workload | Median | p95 | Matched after `gofmt` |
|---|---:|---:|---:|
| [Current file](benchmarks/heldout.json) | 218.5 ms | 1091.6 ms | 238/512 |
| [VS Code with gopls](benchmarks/go-editor.json) | 207.5 ms | 1085.7 ms | 103/158 |
| [Rapid typing (editor subset)](benchmarks/go-typing.json) | 175.9 ms | 1103.9 ms | 34/48 |

On the same 512 current-file gaps, [MLX Community Q8](benchmarks/README.md#public-mlx-checkpoints) cut median latency by **14%** and p95 by **30%**, with 243 matches.

| Go workload | Median | p95 | Matched after `gofmt` |
|---|---:|---:|---:|
| Current file | 188.8 ms | 760.1 ms | 243/512 |
| VS Code with gopls | 183.4 ms | 767.9 ms | 105/158 |
| Rapid typing (editor subset) | 130.8 ms | 672.2 ms | 35/48 |

Timings exclude rendering. [Full results and methodology](benchmarks/README.md).

To measure your own setup, enable `openInline.metrics` and run **OpenInline: Show Performance Dashboard**.

<details>
<summary>View the performance dashboard</summary>

![Dashboard with latency, acceptance and request counts from an editor test that included one intentional timeout](assets/dashboard.png)

</details>

## Additional languages

| Language | Support | Context |
|---|---|---|
| Go | Enabled by default | Current file and up to two related Go files |
| TypeScript, JavaScript (including Node.js), JSX, TSX, Python, Java | Enable `openInline.additionalLanguages` | Current file with language-specific completion rules |
| Other VS Code language IDs | Also list them in `openInline.genericLanguages` | Current file with generic line and suffix handling |

All languages share the same model and endpoint. This example enables the built-in languages plus Rust and Ruby. Changes take effect immediately.

```json
{
  "openInline.additionalLanguages": true,
  "openInline.genericLanguages": ["rust", "ruby"]
}
```

[See the additional language examples and test results](benchmarks/languages/README.md).

## Commands and shortcuts

Search for **OpenInline** in the Command Palette.

| Command | Action |
|---|---|
| Open Settings | Show OpenInline's settings. |
| Select Model | List models from `GET /models` and save your selection. |
| Set or Clear API Key | Save a key for this API base. Submit an empty field to delete it or press Escape to cancel. |
| Check Connection | Check whether the server lists the selected model. This sends no code. |
| Toggle Autocomplete | Enable or disable suggestions. Clicking OpenInline in the status bar does the same. |
| Trigger Completion | Ask VS Code's inline providers for a suggestion immediately. |
| Show Performance Dashboard | Open session statistics beside the editor. Requires `openInline.metrics` for data. |

For manual suggestions only, set `openInline.autoTrigger` to `false` and leave `openInline.enabled` on. To assign Go shortcuts, add either entry to **Preferences: Open Keyboard Shortcuts (JSON)**.

```json
[
  { "key": "alt+shift+i", "command": "openInline.toggle", "when": "editorLangId == go" },
  { "key": "alt+shift+enter", "command": "openInline.trigger", "when": "editorTextFocus && editorLangId == go" }
]
```

## Settings reference

Run **OpenInline: Open Settings** or use the `openInline.` prefix in User Settings. OpenInline ignores workspace overrides.

### Model and connection

| Setting | Default | Behavior |
|---|---|---|
| `endpoint` | `http://127.0.0.1:8000/v1` | API base URL without `/completions`. |
| `model` | empty | Model ID. Required for suggestions. |
| `template` | `qwen` | FIM format. Choose `qwen`, `starcoder` or `custom`. |
| `customTemplate` | empty | Prompt format for `custom`, up to 4096 characters. |

### Completion behavior

| Setting | Default | Behavior |
|---|---|---|
| `enabled` | `true` | Enable suggestions and allow model warm-up. |
| `autoTrigger` | `true` | Request suggestions as you type. |
| `debounceMs` | `0` | Wait 0–2000 ms before a new automatic request. Manual requests and matching suggestions skip the delay. |
| `multiline` | `auto` | `auto` follows language rules. [`adaptive`](benchmarks/README.md#go-stopping-modes) favors one complete line inside a Go expression. `singleLine` always stops at a line break. `multiline` allows more lines after a block. |
| `maxTokens` | `128` | Limit each suggestion to 1–1024 new tokens. |
| `temperature` | `0.1` | Sampling temperature from 0 to 2. Use 0 for greedy decoding where supported. |

<details>
<summary><strong>Context and languages</strong></summary>

| Setting | Default | Behavior |
|---|---|---|
| `additionalLanguages` | `false` | Enable the [additional languages](#additional-languages) and any generic language IDs below. |
| `genericLanguages` | `[]` | Extra VS Code language IDs to use with generic rules. |
| `definitions` | `true` | Include related code from up to two other Go files. Turn off for current-file context only. |
| `lookupMs` | `20` | Wait 1–200 ms for definitions. A visible Go file can supply context if lookup times out. |
| `context` | `responsive` | Select the context limits below. |
| `prefixCharacters` | `0` | Override the preset before the cursor, up to 32768. Zero keeps the preset. |
| `suffixCharacters` | `0` | Override the preset after the cursor, up to 16384. Zero keeps the preset. |

### Context limits

Limits use UTF-16 code units. Related declarations and template markers are additional.

| Preset | Before cursor | After cursor |
|---|---:|---:|
| `compact` | 2048 | 512 |
| `responsive` | 4096 at statement starts, otherwise 3072 | 1024 |
| `balanced` | 4096 | 1024 |
| `extended` | 8192 | 2048 |

</details>

<details>
<summary><strong>Performance and power</strong></summary>

| Setting | Default | Behavior |
|---|---|---|
| `completionCache` | `true` | Reuse a matching stream or up to four recent suggestions in the active file for up to 15 seconds. |
| `timeoutMs` | `1500` | Cancel generation after 100–10000 ms, excluding debounce and lookup time. |
| `warmUpModel` | `false` | Send a one-token request to load the model when you open an enabled language. Server charges may apply. |
| `pauseOnBattery` | `false` | Pause on battery or unknown power. OpenInline checks the extension host every 30 seconds. |
| `metrics` | `false` | Collect session statistics in memory. Turn off to clear them. |

</details>

<details>
<summary><strong>Privacy and security</strong></summary>

| Setting | Default | Behavior |
|---|---|---|
| `exclude` | `[]` | Skip files matching workspace globs such as `["**/generated/**"]`. |
| `allowRemoteEndpoint` | `false` | Allow a trusted remote HTTPS server to receive source and its saved key. |

</details>

### Custom templates

Use `{{prefix}}` and `{{suffix}}` exactly once each. Include `{{context}}` once to insert related declarations as comments. Omitting it skips definition lookup. This example uses StarCoder markers.

```json
{
  "openInline.template": "custom",
  "openInline.customTemplate": "<fim_prefix>{{context}}{{prefix}}<fim_suffix>{{suffix}}<fim_middle>"
}
```

## Privacy

OpenInline sends code around the cursor, including unsaved edits, to the server you configure. For Go, it can also send declarations from related files. Set `openInline.definitions` to `false` for current-file context only.

The default server address is local. Remote HTTPS requires explicit permission. Your server may log requests. See [Privacy](PRIVACY.md) for file exclusions, remote workspaces, API keys and data retention.

## FAQ

**Can I work offline?** Yes. Once the extension, server and model are installed locally, completions can run without internet access.

**Can I keep using Copilot or another assistant?** You can keep its chat features. If suggestions compete, disable inline completions in one provider for the languages you use with OpenInline.

**Why use a base model?** These examples send raw FIM markers to a model trained to fill gaps in code. A chat template can turn the same request into a conversation and produce explanations or code fences.

**How much memory do I need?** Both example downloads are about 3.3 GB. In our [Q8 benchmark](benchmarks/README.md#public-mlx-checkpoints), the oMLX server peaked at 4.81 GB. Allow extra memory for longer contexts, VS Code and the operating system. Try the `compact` context preset if memory is tight.

## Troubleshooting

- **No suggestions** — Check the OpenInline status bar, workspace trust, file exclusions and `editor.inlineSuggest.enabled`. Try a saved file in an enabled language with other completion providers disabled.
- **Disconnected** — Check the endpoint and key. Run **Check Connection**. If the server lacks `GET /models`, enter the model ID manually and try **Trigger Completion**.
- **Slow responses** — Try `compact` context and set `maxTokens` to 64. Enable `warmUpModel` if the first request times out. To send fewer requests while typing, set `debounceMs` to 150.
- **Repeated code** — Check the FIM template and make sure the server accepts raw text completions.

## Project links

[openinline.dev](https://openinline.dev) · [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=nick-rose-gh.openinline) · [GitHub Releases](https://github.com/nick-rose-gh/OpenInline/releases) · [Bugs and feature requests](https://github.com/nick-rose-gh/OpenInline/issues/new/choose)

[Changelog](CHANGELOG.md) · [Build and test](CONTRIBUTING.md#build-and-test) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT license](LICENSE)
