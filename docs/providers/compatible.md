# Other servers and remote HTTPS

By default OpenInline uses a [FIM-compatible model](../models/index.md) and a server that accepts **text completions**. For an instruction-following model, select [Responses API mode](responses.md) or [Anthropic Messages](anthropic.md). If your server only supports `/chat/completions`, it cannot serve OpenInline requests.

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

For [Java completions](../troubleshooting/index.md#java-completion-filters), OpenInline checks for unfinished code when the server reports `finish_reason: "length"`. A `[DONE]` event alone does not imply truncation.

Responses must be valid UTF-8 and fit within 1 MiB. If discovery is unavailable, enter the model ID manually and trigger a completion. **Check Connection** still uses discovery.

With metrics enabled and any positive token price, OpenInline adds `stream_options.include_usage: true` to FIM requests. The server can include usage in its finish frame or send a final usage-only frame. Local models with all five prices set to zero use the original FIM request. [Session cost and receipt coverage](../performance/measure.md#estimate-session-cost)

## Allow a remote endpoint

!!! warning "Review the destination first"
    Pause **Autocomplete** before switching servers. A remote service can receive unsaved edits, code from related files and secrets in comments. Check the service’s logging, retention and billing terms and your project’s permissions. Read [Privacy](../PRIVACY.md).

For remote FIM, replace the example host and model ID in **User Settings**. For an instruction-following model, see [Responses](responses.md) or [Anthropic Messages](anthropic.md). A LAN address outside loopback requires HTTPS and the same explicit permission.

```json
{
  "openInline.apiMode": "fim",
  "openInline.allowRemoteEndpoint": true,
  "openInline.endpoint": "https://inference.example.com/v1",
  "openInline.model": "coder",
  "openInline.template": "qwen",
  "openInline.definitions": false,
  "openInline.additionalDefinitions": false
}
```

Use the final URL directly. Redirects, embedded credentials, query strings and fragments are rejected. Review [language overrides](../configuration/models.md), [save the key](index.md#authentication) and check the connection. Resume autocomplete in a trusted sample folder to test generation. To return to local inference, clear the remote key, restore the loopback endpoint and turn off remote access. Select the local model again.

<script>
  if (location.hash === "#responses-api-mode") location.replace("../responses/");
</script>
