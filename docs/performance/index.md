# Understand latency

Enable `openInline.metrics` in User Settings and run **OpenInline: Show Performance Dashboard**. Type in a representative file. Compare new requests separately from reused suggestions. Turning metrics off clears the session.

![OpenInline dashboard with first text, latency, reuse and request counts from a test with an intentional timeout.](../assets/dashboard.png)

## Read the dashboard

| Measure | What it includes |
| --- | --- |
| First text from server | From request start to the first nonempty text chunk. This approximates time to first token. Buffering can combine tokens. |
| New suggestion | From provider invocation to an offer, including applicable typing delay, file checks, context and generation |
| Reused stream or cached suggestion | Time to return a matching insertion using work already started or finished |
| P95 latency | The 95th percentile of recent offers. A high value can reveal occasional stalls hidden by the median. |

Timings use up to 100 samples per category. VS Code may hide an offer. Counts and full acceptances therefore need interpretation. The provider waits for generation to finish or a stopping rule to fire before returning the suggestion. First text alone doesn’t measure what you see on screen.

## Tune one thing at a time

1. **Slow first request.** A server may need to load weights. Optional `warmUpModel` sends a fixed one-token request when a supported editor is active. It can incur charges even in manual mode.
2. **Slow first text on every request.** Try `compact` context. Larger prompts take more work to process. A remote server adds network travel and may queue requests. Compare similar prompts on the same endpoint.
3. **Fast first text but slow offers.** Reduce `maxTokens` or choose `singleLine`. Automatic stopping uses language rules. Explicit multiline mode still respects marker and repeated-code guards.
4. **Many cancelled requests.** Add a typing delay. Manual requests and matching reuse bypass it. This reduces work at the cost of waiting before fresh automatic requests.
5. **Timeouts.** Check server load and the model first. `timeoutMs` covers generation. Debounce and definition lookup have separate budgets. Raising the timeout can let a slow request finish but also lets you wait longer.

For example, try these settings independently before combining them.

```json
{
  "openInline.metrics": true,
  "openInline.context": "compact",
  "openInline.maxTokens": 64,
  "openInline.debounceMs": 150
}
```

## Context and reuse

The [context presets](../configuration/reference.md#openinlinecontext) cap text before and after the cursor in UTF-16 units. An override of zero keeps that side’s preset. Template markers and related declarations add more text. Your server’s token limit must accommodate the prompt and generated tokens.

A shorter prefix can drop a declaration. A shorter suffix can hide the next statement. If relevant Go definitions are missing, compare lookup timeouts with `lookupMs` and check `gopls` before increasing both windows.

With `completionCache` enabled, typing the beginning of an existing suggestion can reuse the remainder when the scope and suffix still match. The extension keeps one completed suggestion for up to 15 seconds. A different edit can invalidate it.

[Read the versioned benchmark results](results.md) for the distinction between request and editor measurements.
