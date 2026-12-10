# Other servers and remote HTTPS

Check for raw **text completions**. A server advertising an OpenAI-compatible chat API may only implement `/chat/completions`. OpenInline has no chat fallback or provider-specific native API mode.

## API contract

Routes below are relative to the endpoint, normally ending in `/v1`.

| Request | Expected response |
| --- | --- |
| `GET /models` | JSON such as `{"data":[{"id":"coder"}]}`. Discovery has a five-second timeout. |
| `POST /completions` | Server-sent events with text in `choices[0].text`. A single JSON completion also works. |

OpenInline sends `model`, a string `prompt` containing both sides of the cursor, `stream: true`, `max_tokens` and `temperature`. The server must preserve the [FIM markers](../models/index.md). Disable automatic chat wrapping. A typical stream ends like this.

```text
data: {"choices":[{"text":" b","finish_reason":null}]}

data: [DONE]

```

A non-null `finish_reason` can also end a choice. Chat deltas don’t supply the expected text field. Responses must be valid UTF-8 and fit within 1 MiB. If discovery is unavailable, enter the model ID manually and trigger a completion. **Check Connection** still uses discovery.

## Allow a remote endpoint

!!! warning "Review the destination first"
    A remote service receives source, potentially including unsaved edits, related Go code and secrets in comments. Check the service’s logging, retention and billing terms and your project’s permissions. Read [Privacy](../PRIVACY.md).

Replace this illustrative host and model with your server’s values. Use **User Settings**. A LAN address outside loopback requires HTTPS and the same explicit permission.

```json
{
  "openInline.allowRemoteEndpoint": true,
  "openInline.endpoint": "https://inference.example.com/v1",
  "openInline.model": "coder",
  "openInline.template": "qwen",
  "openInline.definitions": false
}
```

Use the final URL directly. Redirects, embedded credentials, query strings and fragments are rejected. [Save the key](index.md#authentication) and check the connection before using a synthetic test file. To return to local inference, clear the remote key, restore the loopback endpoint and turn off remote access. Select the local model again.
