# Responses API mode

Use this mode with an instruction-following model served locally or over HTTPS. The server must support streaming `POST /responses` relative to its API base. A chat-only endpoint won’t work. For models trained to fill gaps directly, start with [local FIM](../models/index.md).

## Before switching

All languages share an endpoint and API mode. Check [language overrides](../configuration/models.md) and any [legacy Markdown selection](../troubleshooting/index.md#migrating-a-markdown-selection). Change or clear IDs that the new server doesn't offer.

## Local server

Keep the server on loopback. In **User Settings**, set **API Mode** to **Responses** and enter the API base and model ID. Replace these example values with those from your local server.

```json
{
  "openInline.apiMode": "responses",
  "openInline.endpoint": "http://127.0.0.1:8000/v1",
  "openInline.model": "local-instruct",
  "openInline.allowRemoteEndpoint": false
}
```

## Hosted server

!!! warning "Review the destination before enabling remote access"
    The provider can receive unsaved edits and code from related files. Check its data handling and pricing, your project’s permissions and [what OpenInline sends](../PRIVACY.md). Pause **Autocomplete** while changing servers.

This OpenAI example enables Markdown and disables definition lookup. It leaves your **Code** switch unchanged. Apply it in **User Settings**, then run **OpenInline: Set or Clear API Key** for that endpoint.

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

To use `gpt-6.1-terra` for writing, add a `markdown` entry to [`openInline.languageModels`](../configuration/models.md). Both IDs must support Responses on the same endpoint. For another provider, use its [HTTPS base URL](compatible.md#allow-a-remote-endpoint) and model IDs.

## Verify a suggestion

1. If required, [save your endpoint key](index.md#authentication). If your server lists models, run **OpenInline: Check Connection**. Otherwise, enter the exact model ID manually.
2. Use a trusted sample folder. Turn on **Autocomplete** and **Code** in Quick Settings, then try [the Go example](../getting-started/index.md#4-fill-a-gap). For writing only, try [the Markdown example](../configuration/languages.md#markdown).
3. If generation fails, [check authentication, the API route and timeouts](../troubleshooting/index.md#connection-and-authentication).

## How requests work

In Responses mode OpenInline sends a cursor-marker prompt to `POST /responses` with `stream: true` and `store: false`. It consumes `response.output_text.delta` events and applies the usual language-specific stopping rules. If a model echoes the request’s cursor marker, OpenInline discards the suggestion. Source and optional related declarations are subject to the provider’s data-handling policy. Model discovery still uses `GET /models`.

If a response ends with `response.incomplete` and reason `max_output_tokens`, [Java filters](../troubleshooting/index.md#java-completion-filters) can preserve a complete statement before the cutoff.

The FIM template, temperature and model warm-up settings apply only in FIM mode. Luna and Terra use reasoning effort `none` for inline suggestions. Other model IDs use the provider’s default. Set the code and Markdown token limits within the provider’s supported range. See the [Go and Markdown comparison](../performance/results.md#responses-api-results) for quality, latency and cost.

## Return to local FIM

Pause autocomplete. If you no longer need the remote key, clear it while the remote endpoint is still selected. Restore your local API base, default model and language overrides. Set `openInline.apiMode` to `fim`, turn off `openInline.allowRemoteEndpoint` and [check your FIM template](../models/index.md#match-the-template). Review definition lookup preferences before resuming.
