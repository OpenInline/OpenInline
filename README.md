# OpenInline – Fast Local AI Autocomplete

OpenInline suggests Go code at the cursor in desktop VS Code. It sends the code before and after the gap to a fill-in-the-middle (FIM) model. Optional gopls lookups add relevant declarations from the same workspace folder. The extension has no runtime npm dependencies or telemetry service.

![A VS Code editor showing the suggested b after return a + in a Go function](assets/completion.png)

## First suggestion

1. Start one of the servers below. Choose a **base model trained for FIM**. A chat model may repeat your whole function.
2. Use VS Code 1.96 or later. In a separate profile run **Extensions: Install from VSIX…** and select `openinline.vsix`. Disable other inline providers in that profile. Keep `editor.inlineSuggest.enabled` on.
3. Run **OpenInline: Open Settings** from the Command Palette. Set the API base including `/v1`. If needed, run **OpenInline: Set or Clear API Key** and enter the token without a Bearer prefix.
4. Run **OpenInline: Select Model**. If the server lacks a model list, enter the exact ID in `openInline.model`. The extension stays idle until you choose one. **Check Connection** only checks model discovery.
5. Open a trusted local folder and save this as `sum.go`. Place the cursor after `+` and run **OpenInline: Trigger Completion**. Tab accepts the gray text, Escape dismisses it, and Undo reverses an acceptance. The Go extension and gopls are optional.

```go
package demo

func Sum(a, b int) int {
    return a +
}
```

### Server examples

**llama.cpp** worked well here with [Qwen2.5-Coder 3B Base Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF). With the downloaded GGUF in your current directory, run

```sh
llama-server -m qwen2.5-coder-3b-q8_0.gguf --alias coder --host 127.0.0.1 --port 8080 -c 8192 -np 1
```

Use these VS Code User Settings for that command.

```json
{
  "openInline.endpoint": "http://127.0.0.1:8080/v1",
  "openInline.model": "coder",
  "openInline.template": "qwen"
}
```

**oMLX** on Apple silicon also worked well with the [original BF16 base](https://huggingface.co/Qwen/Qwen2.5-Coder-3B). Place the model folder under the server's model directory, start oMLX, and choose its advertised ID. For a separate CLI instance with a dedicated model directory, use

```sh
omlx serve --base-path "$HOME/.openinline-omlx" --model-dir "$HOME/Models" --host 127.0.0.1 --port 8000
```

Use `http://127.0.0.1:8000/v1` and `qwen`. Enable warm-up if loading the model takes longer than your timeout. Quantization, speculative decoding and MTP belong on the server. No runtime adapter is required. Check model licenses separately.

On a Mac Studio, llama.cpp Q8 and stock oMLX BF16 each matched all 12 short examples over three passes. Median warm generation was 20 ms and 45 ms respectively in the final run. The tested MLX 4-bit conversion and Ollama configuration had substantially lower match rates. See the [reproduction guide and latest measurements](benchmarks/README.md) before comparing hardware. These small tests exclude editor overhead.

## Commands and status

All seven commands start with **OpenInline**. Search that name in the Command Palette.

| Command | When to use it |
|---|---|
| Open Settings | Review User Settings filtered to this extension. |
| Select Model | Fetch `GET /v1/models` and save a model ID. |
| Set or Clear API Key | Store a key for this API base in SecretStorage. Submit an empty input to remove it. Escape leaves it alone. |
| Check Connection | Verify discovery and check if the selected model is listed. This sends no code. |
| Toggle Autocomplete | Switch suggestions on or off across this profile. Clicking the Go status item does the same. |
| Trigger Completion | Request a suggestion now, including in manual mode. This invokes VS Code's inline providers. |
| Show Performance Dashboard | Open a live view beside the editor. Enable `metrics` to collect data. |

The Go status item shows **Enabled** or **Manual** when ready, **Generating** or **Warming up** during work, and **Disconnected** after a failed request. Check the server and run Check Connection to retry. **Select model**, **Disabled**, **Invalid settings** and the two **Paused** states explain why requests are idle. Enabled indicates readiness, not a server health probe.

For an optional shortcut, open **Preferences: Open Keyboard Shortcuts (JSON)** and add either entry to the existing array. No shortcuts are claimed by default.

```json
[
  { "key": "alt+shift+i", "command": "openInline.toggle", "when": "editorLangId == go" },
  { "key": "alt+shift+enter", "command": "openInline.trigger", "when": "editorTextFocus && editorLangId == go" }
]
```

## Settings reference

Use the `openInline.` prefix in **User Settings**. All 22 settings are machine-scoped. Workspace values cannot authorize a destination or change these controls.

| Setting | Default | Effect and use |
|---|---|---|
| `enabled` | `true` | Master switch for completion and warm-up. Explicit setup commands still work. |
| `endpoint` | `http://127.0.0.1:8000/v1` | API base, without `/completions`. No embedded credentials, queries, fragments or redirects. |
| `model` | empty | Exact model ID for streaming `POST /v1/completions`. |
| `template` | `qwen` | Choose `qwen`, `starcoder` or `custom` to match training markers. |
| `context` | `responsive` | Choose the prefix and suffix limits below. |
| `definitions` | `true` | Ask Go providers for up to two related files or declarations. Disable for current-file-only prompts. |
| `lookupMs` | `20` | Wait 1–200 ms for definitions, then fall back to local context. |
| `timeoutMs` | `1500` | Cancel generation after 100–10000 ms. Raise on slower servers. Excludes lookup and debounce. |
| `exclude` | `[]` | Extra workspace-relative globs such as `["**/generated/**"]`. Applied to completions and related files. |
| `metrics` | `false` | Keep local in-memory counters and latency samples. Disable to reset. |
| `debounceMs` | `0` | Wait 0–2000 ms after typing. Manual invocations skip this wait. |
| `maxTokens` | `128` | Request 1–1024 new tokens. Shorter limits reduce worst-case generation time. |
| `temperature` | `0.1` | Request a sampling temperature from 0 to 2. Try 0 for greedy decoding where supported. |
| `multiline` | `auto` | `auto` stops at Go block boundaries. `singleLine` cuts at the first newline. `multiline` allows further lines at end of file. All retain marker, size and suffix guards. |
| `autoTrigger` | `true` | Set false for manual invocation only. Keep `enabled` on. |
| `completionCache` | `true` | Share matching streams and reuse one result for up to 15 seconds when typing through it. Disable to request fresh completions. |
| `prefixCharacters` | `0` | Override characters before the cursor, up to 32768. Zero uses the preset. |
| `suffixCharacters` | `0` | Override characters after the cursor, up to 16384. Zero uses the preset. |
| `pauseOnBattery` | `false` | Pause on battery or unknown power. Checks the extension host every 30 seconds. Setup commands remain available. |
| `customTemplate` | empty | With `template` set to `custom`, supply a marker string up to 4096 characters. See below. |
| `allowRemoteEndpoint` | `false` | Permit remote HTTPS. The selected server will receive source and its key. Only enable for a trusted service. |
| `warmUpModel` | `false` | Send a one-token synthetic request on activation of a configured model in a Go editor. May load weights or incur charges. Uses a 30-second timeout. |

**Context sizes** in UTF-16 units before / after the cursor are `compact` 2048 / 512, `responsive` 3072 / 1024 inside expressions or 4096 / 1024 at statement starts, `balanced` 4096 / 1024 and `extended` 8192 / 2048. Declaration snippets and template markers are additional. Increase the server context window when using long prompts.

**Custom templates** must contain exactly one `{{prefix}}` and one `{{suffix}}`. Add `{{context}}` once to include commented declarations. Without it, custom templates skip lookup. The extension trims indentation on blank lines and appends a newline to short nonempty suffixes. For example, to express StarCoder-style ordering, use

```json
{
  "openInline.template": "custom",
  "openInline.customTemplate": "<fim_prefix>{{context}}{{prefix}}<fim_suffix>{{suffix}}<fim_middle>"
}
```

**Lower-resource starting point** for a laptop or small desktop. Adjust the timeout to your model's observed speed.

```json
{
  "openInline.context": "compact",
  "openInline.debounceMs": 150,
  "openInline.maxTokens": 64,
  "openInline.timeoutMs": 3000,
  "openInline.pauseOnBattery": true
}
```

## Measuring suggestions

![OpenInline showing the dashboard beside a synthetic Go fixture in VS Code](assets/dashboard.png)

The dashboard updates once a second while open. Median and p95 cover the last 100 offered suggestions, including debounce and reuse. Other totals span the extension session. Acceptance divides full accepts by returned offers, including suggestions VS Code may hide. Partial accepts do not count as full accepts. Cancellation rate divides canceled eligible calls by eligible calls. A server may keep working after disconnect. Screenshot values come from an automated editor test that deliberately triggers a timeout.

## Troubleshooting and privacy

- With no suggestion, check the status item, saved Go file, folder trust, exclusions, configured model and VS Code inline suggestions. If needed, try manual mode and disable competing providers.
- Whole functions or repeated text usually warrant checking the base model, FIM markers, quantization and server chat wrapping. Review output before accepting, especially around incomplete syntax. Go stopping rules are lexical.
- Only loopback HTTP(S) is enabled by default. In a remote workspace, loopback belongs to the extension host. The server can log code, including unsaved changes. See [privacy](PRIVACY.md) and [security](SECURITY.md).
- **Migrating from Go Local FIM** — disable the old extension, copy your ten existing User Settings from `goLocalFim.*` to `openInline.*` and re-enter any key. Command IDs now start with `openInline.` and the old `stats` command opens the dashboard. No credentials or profile settings are migrated automatically. To roll back, disable OpenInline and re-enable the prototype.

See [contributing](CONTRIBUTING.md) for building and testing. MIT licensed. No server, model weights or third-party extension code are bundled.
