# Other servers and remote HTTPS

By default OpenInline uses a [FIM-compatible model](../models/index.md) and a server that accepts **text completions**. For an instruction-following model, select [Responses API mode](#responses-api-mode). If your server only supports `/chat/completions`, it cannot serve OpenInline requests.

## API contract

Routes below are relative to the endpoint, normally ending in `/v1`.

| Request | Expected response |
| --- | --- |
| `GET /models` | JSON such as `{"data":[{"id":"coder"}]}`. Discovery has a five-second timeout. |
| `POST /completions` | Server-sent events with text in `choices[0].text`. A single JSON completion also works. |

OpenInline sends `model`, a string `prompt` containing both sides of the cursor, `stream: true`, `max_tokens` and `temperature`. The server must preserve the [FIM markers](../models/index.md#match-the-template). Disable automatic chat wrapping. For example, the following stream inserts a space and `b`.

```text
data: {"choices":[{"text":" b","finish_reason":null}]}

data: [DONE]

```

Send each JSON event on a single `data:` line. End the stream with `[DONE]` or a finish reason such as `stop` or `length`. OpenInline accepts a complete final event without a trailing newline. It discards partial text if the server reports a failure, cancellation or content filter. Chat deltas don’t supply the expected text field.

For [Java completions](../troubleshooting/index.md#java-completion-filters), OpenInline checks for unfinished code when the server reports `finish_reason: "length"` or a Responses stream ends with `response.incomplete` and reason `max_output_tokens`. A `[DONE]` event alone does not imply truncation.

Responses must be valid UTF-8 and fit within 1 MiB. If discovery is unavailable, enter the model ID manually and trigger a completion. **Check Connection** still uses discovery.

With metrics enabled and any positive token price, OpenInline adds `stream_options.include_usage: true` to FIM requests. The server can include usage in its finish frame or send a final usage-only frame. Local models with all five prices set to zero use the original FIM request. [Session cost and receipt coverage](../performance/measure.md#estimate-session-cost)

## Responses API mode

Before switching from a local server to a remote endpoint, review [language overrides](../configuration/index.md#choose-a-model-by-language) in `openInline.languageModels` and any legacy `openInline.markdownModel` setting. These selections still take precedence over the new default. Remove local overrides or replace them with model IDs the remote server supports.

To use OpenAI, add these **User Settings** and run **OpenInline: Set or Clear API Key**. Completions send text around the cursor to your configured endpoint. The example limits context to the current file and enables Markdown alongside Go.

```json
{
  "openInline.apiMode": "responses",
  "openInline.allowRemoteEndpoint": true,
  "openInline.endpoint": "https://api.openai.com/v1",
  "openInline.model": "gpt-6-luna",
  "openInline.markdown": true,
  "openInline.definitions": false,
  "openInline.additionalDefinitions": false
}
```

To use `gpt-6.1-terra` for writing, add a `markdown` entry to [`openInline.languageModels`](../configuration/index.md#use-a-different-model-for-writing). Both models must support Responses on the same endpoint. When returning to local FIM, restore your local endpoint and model IDs, including any language overrides, set `openInline.apiMode` to `fim`, and turn off remote access.

In Responses mode OpenInline sends a cursor-marker prompt to `POST /responses` with `stream: true` and `store: false`. It consumes `response.output_text.delta` events and applies the usual language-specific stopping rules. If a model echoes the request’s cursor marker, OpenInline discards the suggestion. Source and optional related declarations are subject to the provider’s data-handling policy. A compatible local Responses server can use a loopback endpoint. Model discovery still uses `GET /models`.

The FIM template, temperature and model warm-up settings apply only in FIM mode. Luna and Terra use reasoning effort `none` for inline suggestions. Other model IDs use the provider’s default. Set the code and Markdown token limits within the provider’s supported range. See the [Go and Markdown comparison](../performance/results.md#responses-api-results) for quality, latency and cost.

## Allow a remote endpoint

!!! warning "Review the destination first"
    A remote service receives source, potentially including unsaved edits, code from related files and secrets in comments. Check the service’s logging, retention and billing terms and your project’s permissions. Read [Privacy](../PRIVACY.md).

In **User Settings**, replace the example host and model ID with your own. A LAN address outside loopback requires HTTPS and the same explicit permission.

```json
{
  "openInline.allowRemoteEndpoint": true,
  "openInline.endpoint": "https://inference.example.com/v1",
  "openInline.model": "coder",
  "openInline.template": "qwen",
  "openInline.definitions": false,
  "openInline.additionalDefinitions": false
}
```

Use the final URL directly. Redirects, embedded credentials, query strings and fragments are rejected. [Save the key](index.md#authentication) and check the connection before using a synthetic test file. To return to local inference, clear the remote key, restore the loopback endpoint and turn off remote access. Select the local model again.
