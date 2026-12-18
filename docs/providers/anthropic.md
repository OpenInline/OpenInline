# Anthropic Messages

Use Claude for inline completions with the [Messages API](https://platform.claude.com/docs/en/build-with-claude/streaming). Start with Haiku 5.5 for low cost or Sonnet 5.5 for harder Go edits. [Compare speed, quality and cost](../performance/hosted.md) before choosing.

!!! warning "Pause autocomplete before switching providers"
    Anthropic receives the text around the cursor, including unsaved changes. Check your project’s policy and [what OpenInline sends](../PRIVACY.md). Automatic completions can generate many paid requests.

## Connect to Claude

1. Apply the following in VS Code **User Settings**. Remove any [language overrides](../configuration/models.md) that point to another provider. All languages use the same server.
2. Run **OpenInline: Set or Clear API Key** and enter your Anthropic key. VS Code keeps it in SecretStorage for this API base.
3. Run **OpenInline: Check Connection** to list models. Resume autocomplete in a trusted sample folder and run **OpenInline: Trigger Completion** to verify generation.

```json
{
  "openInline.apiMode": "anthropic",
  "openInline.endpoint": "https://api.anthropic.com/v1",
  "openInline.allowRemoteEndpoint": true,
  "openInline.model": "claude-haiku-5-5",
  "openInline.markdown": true,
  "openInline.markdownMaxTokens": 32,
  "openInline.definitions": false,
  "openInline.additionalDefinitions": false
}
```

The example disables definition lookup and raises the Markdown limit from 24 to 32 tokens. [Both Haiku and Sonnet 5.5 returned more useful suggestions](../performance/hosted.md#claude-follow-ups) at 32 in our writing test. For manual use only, set `openInline.autoTrigger` to `false`. To use Sonnet for Go while keeping Haiku for Markdown, set `openInline.languageModels` to `{ "go": "claude-sonnet-5-5" }`.

## Model settings

| Model ID | Request settings |
| --- | --- |
| `claude-haiku-5-5` | Low effort, thinking disabled |
| `claude-sonnet-5-5` | Low effort, thinking between tools |
| `claude-opus-5-5` | Low effort, adaptive thinking. Optional Fast mode |
| `claude-haiku-4-5-20251001` or `claude-haiku-4-5` | Temperature zero, thinking disabled |

Other model IDs use provider defaults. Only Opus 5.5 requests [Fast mode](https://platform.claude.com/docs/en/build-with-claude/fast-mode) when you select `openInline.serviceTier` = `fast`. This costs more and may require account access. Ultrafast has no effect on Claude. [Check bundled rates and session estimates](../performance/measure.md#estimate-session-cost).

## What travels over the connection

OpenInline sends the insertion instructions and a document excerpt with a cursor marker to `POST /messages`. It streams text over HTTPS. It sends no tools, assistant prefill or prior conversation. Thinking and tool blocks stay out of suggestions. [Code cleanup](responses.md#cleaning-up-code-suggestions) applies before insertion. OpenInline checks for refusals in the data already received with the text. If it stops early at a local boundary, it cannot see events sent later.

The model picker and connection check follow `GET /models` pages on the same endpoint. Discovery stops with an error if a cursor repeats or the list exceeds 50 pages, 1 MiB or five seconds. Both API routes use the `x-api-key` header. The Responses WebSocket setting, FIM template, temperature slider and warm-up have no effect here. To switch back, [restore your local FIM settings](responses.md#return-to-local-fim).
