# OpenInline

**OpenInline brings local code completion to VS Code for Go developers.** Connect it to llama.cpp or oMLX and start typing. Press **Tab** to accept an inline suggestion or **Esc** to dismiss it.

![OpenInline suggests b to complete return a + in Go](assets/completion.png)

OpenInline sends code on both sides of the cursor to a fill-in-the-middle (FIM) model. If you type `user.`, OpenInline can use `gopls` to find the struct definition in another file and show the model which fields are available.

As you type, OpenInline reuses suggestions that still match and cancels stale requests. The optional [performance dashboard](#performance) shows how long suggestions take and how often you accept them.

OpenInline connects to a local server by default and has no telemetry. You can also [enable TypeScript, JavaScript, Python and Java](#additional-languages).

## Get started

1. Start a [local server](#server-examples) with a FIM model. It must accept raw prompts at `POST /v1/completions` without adding a chat template.
2. In desktop VS Code 1.96 or later, run **Extensions: Install from VSIX…** and select `openinline.vsix`. Skip this step if OpenInline is already installed.
3. Run **OpenInline: Open Settings** from the Command Palette. Set the API base URL, including `/v1`. If the server requires a key, run **OpenInline: Set or Clear API Key** and paste the key without the `Bearer` prefix.
4. Run **OpenInline: Select Model** or enter the server's model ID in `openInline.model`.
5. In a trusted workspace, save the example below as `sum.go`. Put the cursor after `+` and run **OpenInline: Trigger Completion**. Press **Tab** to accept or **Escape** to dismiss.

```go
package demo

func Sum(a, b int) int {
    return a +
}
```

The server can see unsaved edits and related Go code. Remote HTTPS requires explicit permission. See [Privacy](PRIVACY.md) for file exclusions, credentials and data retention.

## Server examples

Choose one setup below. Both use the base version of Qwen2.5-Coder 3B. The commands assume you have the [Hugging Face CLI](https://huggingface.co/docs/huggingface_hub/en/guides/cli) (`hf`) and your chosen server installed.

### llama.cpp

From a directory outside your project, download [Qwen2.5-Coder 3B Base Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF) (3.3 GB) and start `llama-server`.

```sh
hf download ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF qwen2.5-coder-3b-q8_0.gguf --local-dir .
llama-server -m qwen2.5-coder-3b-q8_0.gguf --alias coder --host 127.0.0.1 --port 8080 -c 8192 -np 1
```

Use these VS Code User Settings.

```json
{
  "openInline.endpoint": "http://127.0.0.1:8080/v1",
  "openInline.model": "coder",
  "openInline.template": "qwen"
}
```

### oMLX

On Apple silicon, download [Qwen2.5-Coder 3B Base BF16](https://huggingface.co/Qwen/Qwen2.5-Coder-3B) (6.2 GB) into its own folder under `~/Models`, then start oMLX.

```sh
hf download Qwen/Qwen2.5-Coder-3B --local-dir "$HOME/Models/Qwen2.5-Coder-3B"
omlx serve --base-path "$HOME/.openinline-omlx" --model-dir "$HOME/Models" --host 127.0.0.1 --port 8000
```

Keep the default endpoint and `qwen` template, then run **OpenInline: Select Model**. For model and server comparisons, see the [Go completion benchmarks](benchmarks/README.md).

## Commands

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

For manual suggestions only, set `openInline.autoTrigger` to `false` and leave `openInline.enabled` on. To assign shortcuts, add either entry to **Preferences: Open Keyboard Shortcuts (JSON)**.

```json
[
  { "key": "alt+shift+i", "command": "openInline.toggle", "when": "editorLangId == go" },
  { "key": "alt+shift+enter", "command": "openInline.trigger", "when": "editorTextFocus && editorLangId == go" }
]
```

## Additional languages

Go is enabled by default. Turn on `openInline.additionalLanguages` in User Settings for TypeScript, JavaScript (including Node.js), Python and Java. JSX and TSX use the JavaScript and TypeScript rules. Changes take effect immediately.

For other languages, optionally list VS Code language IDs in `openInline.genericLanguages`. This example also enables Rust and Ruby with basic line and suffix handling.

```json
{
  "openInline.additionalLanguages": true,
  "openInline.genericLanguages": ["rust", "ruby"]
}
```

These languages use the same model and endpoint as Go and send only the current file’s context. See the [completion samples and results](benchmarks/languages/README.md).

## Settings reference

Use the `openInline.` prefix in User Settings. OpenInline ignores workspace overrides.

| Setting | Default | Behavior |
|---|---|---|
| `enabled` | `true` | Enable suggestions and allow model warm-up. |
| `additionalLanguages` | `false` | Enable the [additional languages](#additional-languages) and any generic language IDs below. |
| `genericLanguages` | `[]` | Extra VS Code language IDs to use with generic rules. |
| `endpoint` | `http://127.0.0.1:8000/v1` | API base URL without `/completions`. |
| `model` | empty | Model ID. Required for suggestions. |
| `template` | `qwen` | FIM format. Choose `qwen`, `starcoder` or `custom`. |
| `customTemplate` | empty | Prompt format for `custom`, up to 4096 characters. |
| `autoTrigger` | `true` | Request suggestions as you type. |
| `debounceMs` | `0` | Wait 0–2000 ms after typing. Manual requests skip the delay. |
| `maxTokens` | `128` | Limit each suggestion to 1–1024 new tokens. |
| `temperature` | `0.1` | Sampling temperature from 0 to 2. Use 0 for greedy decoding where supported. |
| `multiline` | `auto` | `auto` uses language-specific stopping rules, including completed Go blocks at the end of the file. `singleLine` stops at the first line break. `multiline` allows more lines after a block. |
| `completionCache` | `true` | Reuse a matching stream or a completed suggestion for up to 15 seconds as you type. |
| `context` | `responsive` | Select the context limits below. |
| `prefixCharacters` | `0` | Override the preset before the cursor, up to 32768. Zero keeps the preset. |
| `suffixCharacters` | `0` | Override the preset after the cursor, up to 16384. Zero keeps the preset. |
| `definitions` | `true` | Include related code from up to two other Go files. Turn off for current-file context only. |
| `lookupMs` | `20` | Wait 1–200 ms for definitions before continuing without them. |
| `exclude` | `[]` | Skip files matching workspace globs such as `["**/generated/**"]`. |
| `timeoutMs` | `1500` | Cancel generation after 100–10000 ms, excluding debounce and lookup time. |
| `pauseOnBattery` | `false` | Pause on battery or unknown power. OpenInline checks the extension host every 30 seconds. |
| `warmUpModel` | `false` | Send a one-token request to load the model when you open an enabled language. Server charges may apply. |
| `allowRemoteEndpoint` | `false` | Allow a trusted remote HTTPS server to receive source and its saved key. |
| `metrics` | `false` | Collect session statistics in memory. Turn off to clear them. |

### Context limits

Limits use UTF-16 code units. Related declarations and template markers are additional.

| Preset | Before cursor | After cursor |
|---|---:|---:|
| `compact` | 2048 | 512 |
| `responsive` | 4096 at statement starts, otherwise 3072 | 1024 |
| `balanced` | 4096 | 1024 |
| `extended` | 8192 | 2048 |

### Custom templates

Use `{{prefix}}` and `{{suffix}}` exactly once each. Include `{{context}}` once to insert related declarations as comments. Omitting it skips definition lookup. This example uses StarCoder markers.

```json
{
  "openInline.template": "custom",
  "openInline.customTemplate": "<fim_prefix>{{context}}{{prefix}}<fim_suffix>{{suffix}}<fim_middle>"
}
```

## Performance

Enable `openInline.metrics` and run **OpenInline: Show Performance Dashboard**. Median and p95 latency cover the last 100 suggestions, including debounce and reuse. The acceptance rate is the share of returned suggestions accepted in full. VS Code can hide some suggestions, so this rate may understate how often you accept what you see.

![Example dashboard from an editor test with one intentional timeout](assets/dashboard.png)

## Troubleshooting

- **No suggestions** — Check the OpenInline status bar, workspace trust, file exclusions and `editor.inlineSuggest.enabled`. Try a saved file in an enabled language with other completion providers disabled.
- **Disconnected** — Check the endpoint and key. Run **Check Connection**. If the server lacks `GET /models`, enter the model ID manually and try **Trigger Completion**.
- **Slow responses** — Try `compact` context and set `maxTokens` to 64. Enable `warmUpModel` if the first request times out. To send fewer requests while typing, set `debounceMs` to 150.
- **Repeated code** — Check the FIM template and make sure the server accepts raw text completions.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT license](LICENSE)
