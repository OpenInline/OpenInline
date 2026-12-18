# Measuring performance in VS Code

Enable `openInline.metrics` in User Settings and run **OpenInline: Show Performance Dashboard**. The dashboard opens beside your editor and remembers the selected tab for the current session.

| Tab | Use it to |
| --- | --- |
| **Overview** | Check latency, acceptance, [reuse](#reuse-and-partial-edits) and [estimated cost](#estimate-session-cost). |
| **Recent Activity** | [Find a missing suggestion](#recent-activity) without interrupting your typing. |
| **Models & Languages** | [Compare models](#compare-models-and-languages) on your own files. |
| **Diagnostics** | Inspect cancellations, errors, stopping reasons and context lookups. For settings and connection issues, use [Run Diagnostics](../troubleshooting/index.md). |

![Overview tab in VS Code showing latency and session totals from a local mock server.](../assets/dashboard.png)

## Recent activity

Keep typing, then open **Recent Activity**. Each row shows when the attempt started, the model and language, elapsed time and the [outcome](../troubleshooting/index.md#inspect-the-last-completion). When available, it also shows the source and why generation stopped. A pending attempt updates in place. Times use the extension host’s clock.

![Recent Activity showing a cached Go offer, two suppressed Markdown suggestions and a timeout in a local mock session.](../assets/recent-activity.png)

In this example, **No insertion** on the Markdown request means the suggested text overlapped the document after the cursor. **Timed out** on the Go request means the server missed the deadline. The timings come from a mock server.

OpenInline keeps the newest **10 attempts** in memory by default. Set `openInline.metricsHistorySize` to a whole number from **1 to 100**. Lowering it immediately trims the live and paused lists. Increasing it only affects future attempts.

- **Show cancelled** reveals cancellations hidden by default. They count toward the limit, so you may see fewer rows while typing quickly.
- **Pause updates** freezes this list while collection continues. **Resume updates** returns to the latest attempts. Closing the dashboard releases the paused copy.
- **Clear history** removes both lists and resumes updates. It keeps the session totals and model comparisons.

With metrics off, [Show Last Completion Details](../troubleshooting/index.md#inspect-the-last-completion) still explains the latest attempt.

## Definition lookups

**Recent Activity** and **Show Last Completion Details** show the time spent looking for related code and whether the lookup found any. If the request skipped lookup or reused a suggestion, it has no new lookup time.

In **Diagnostics**, compare **Lookup median** and **Lookup P95** with **Found related code**. A lookup counts when OpenInline finds a symbol to ask about. A match means eligible text fit the budget, even if the request was later cancelled. **With definitions** counts prompts prepared with that text. A definition cache hit reuses a location and still checks the file.

**Models & Languages** shows the median lookup time and match rate for each model and language with lookups. Timing covers provider calls and excerpt selection, including any Go fallback. It overlaps other request preparation. If timeouts are frequent, try a small increase to [`lookupMs` for that language](../configuration/models.md#tune-generation-by-language).

## Compare models and languages

Use [Switch to Previous Model](../configuration/models.md#compare-two-models) to try two models on similar edits. The dashboard groups suggestions by model ID and VS Code language ID. It keeps the first 32 combinations separate and groups the rest under **Other models and languages**.

- **Median** and **P95** include reused suggestions. Compare **New** for the median wait on fresh offers. **First text** measures median time to the first chunk from the server.
- **≤150 ms**, **≤250 ms** and **≤500 ms** show the share of offers returned within each deadline. Empty results and cancelled requests are excluded. These percentages measure speed, not correctness.
- **Accepted** includes full suggestions and explicit first-guard choices. An acceptance counts toward the model that produced the offer. Each card also shows reuse, cancellations, timeouts and estimated cost for priced completion requests. Warm-ups count only toward the session estimate.

If two servers use the same model ID, their results for the same language share a card. Reset the session to start a separate comparison.

## Reuse and partial edits

- **Cache and stream matches** counts callbacks that found reusable work, even if later cancelled. **Reused offers** is the share of nonempty suggestions returned through those paths.
- **Estimated wait saved** adds up the difference between each reused offer’s latency and the recent median for fresh offers on that model and language. It requires three prior fresh offers and excludes the overflow group. Slower hits reduce the estimate. **Offers in estimate** shows how many comparisons contributed.
- [Stepping back](../configuration/behavior.md#accept-a-portion) restores the original suggestion without recording a new request. Finishing it with Tab counts the entire suggestion once on its original model and language.
- **First guard only** counts confirmed selections of the shorter Go alternative. **Matching prefix edits** shows the number and total length of multi-character insertions matching the start of a longer cached suggestion. These can include native word acceptance, typing or paste. Single-character edits and replacements are excluded. These counts stay separate from confirmed acceptances.
- **Suppressed suggestions** counts results withheld by a local rule, including a changed prefix. **Empty responses** counts replies with no usable text and no local stop. **Already typed or accepted** means you entered the whole suggestion before the stream finished. It does not count as a confirmed acceptance. For one request, use [Show Last Completion Details](../troubleshooting/index.md#inspect-the-last-completion).

## Manage session statistics

The visible dashboard refreshes once a second. Hiding the panel pauses rendering while collection continues. Turning off metrics clears session data.

The most recently used model and language appear first. Each completion request moves its card to the top, including cache hits. Choose **Sort** to switch to first use, model name, offer count, median latency or acceptance rate.

**Reset session** clears the counters and activity history after confirmation and leaves metrics on. Reset before each trial if you change checkpoints under the same model ID.

**Export anonymous JSON** opens a save dialog. The file contains session totals including requests skipped by Economy Mode, elapsed seconds, stop counts and a group for each comparison card in first-use order. It omits individual attempts, timestamps, model and language IDs, document paths, prompts, completions and endpoint details. Review the numbers before sharing them. Small samples and request costs can still reveal usage patterns.

## Read the dashboard

| Measure | What it includes |
| --- | --- |
| First text from server | From request start to the first nonempty text chunk. This approximates time to first token. Buffering can combine tokens. |
| New suggestion | From provider invocation to an offer, including applicable typing delay, file checks, context and generation |
| Reused stream or cached suggestion | Time to return a matching insertion using work already started or finished |
| P95 latency | The 95th percentile of recent offers. A high value can reveal occasional stalls hidden by the median. |
| Accepted chars / minute | Accepted characters divided by elapsed session minutes, including idle time. Appears after one minute. |
| Accepted / generated chars | Accepted characters divided by characters received from the server. Reusing cached text can push this above 100%. |

Timings use up to 100 samples per category. The acceptance rate counts accepted offers as a share of offers returned to VS Code, including any it hides. A Go completion with two guard choices counts as one offer. Accepting either choice records the number of characters inserted. The provider waits for generation to finish or a stopping rule to fire before returning the suggestion. First text alone doesn’t measure what you see on screen.

For a dedicated oMLX autocomplete server, [compare Burst Decode settings](../providers/omlx.md#burst-decode-for-short-suggestions). Turning it off reduced median Go latency on both tested Qwen2.5-Coder checkpoints.

## Estimate session cost

The dashboard shows estimated USD for model requests with reported token usage, including warm-ups. Reusing an existing suggestion adds no charge. A cancelled request can still count toward the estimate if the provider returns usage. **Priced requests with usage** shows coverage. A partial total excludes requests without a usable receipt, which can happen when you type again or OpenInline stops a stream early. Claude’s initial token count is provisional. OpenInline needs an updated output count to price the request. With no receipts for priced requests, the dashboard shows **Usage unavailable**. In the [0.13.0 hosted benchmark](hosted.md#method-and-limits), 178 of 3,597 requests had no receipt. A missing receipt does not mean the request was free.

In User Settings, search for `PricePerMillion`. A positive rate overrides that category across models for future requests, including paid speed tiers. Zero uses the bundled rate for a recognized ID in the matching API mode. FIM and unknown IDs default to zero. With metrics on and any positive FIM rate, OpenInline requests streaming usage. With all FIM rates at zero or metrics off, it omits that option.

### Bundled rates

Standard USD per million text tokens, checked December 18, 2026. These values ship with OpenInline. Viewing the dashboard makes no pricing request.

| Model | Input | Cache read | Short write | Long write | Output |
| --- | ---: | ---: | ---: | ---: | ---: |
| GPT-6 Luna | $0.10 | $0.01 | $0.125 | $0.25 | $0.50 |
| GPT-6.1 Terra | $1 | $0.05 | $1.25 | $2.50 | $5 |
| GPT-6.1 Sol and GPT-6.2 Sol | $2 | $0.10 | $2.50 | $5 | $10 |
| Claude Haiku 4.5 | $1 | $0.10 | $1.25 | $2 | $5 |
| Claude Haiku 5.5 | $0.10 | $0.01 | $0.125 | $0.20 | $0.50 |
| Claude Sonnet 5.5 | $2 | $0.10 | $2.50 | $4 | $10 |
| Claude Opus 5.5 | $4 | $0.20 | $5 | $8 | $20 |

- **Fast** doubles bundled rates for Luna, Terra, Sol and Opus 5.5. **Ultrafast** uses 6× for Sol 6.1. For Sol 6.2 it uses 3× through February 28, 2027 Pacific time, then 6×. OpenInline uses the reported speed when available, otherwise the requested supported tier.
- **Cache writes** use `cacheWrite30mPricePerMillion` and `cacheWrite12hPricePerMillion`. These represent 30 minutes and 12 hours for OpenAI, 5 minutes and 1 hour for Claude. Writes without a duration use the short rate.
- **Your bill** can differ with usage limits, retention, credits, discounts, custom endpoints and rate changes. These estimates use short-context rates. Check [OpenAI pricing](https://developers.openai.com/api/docs/pricing) and [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing), or [compare costs on the same prompts](hosted.md#speed-quality-and-cost).

## Economy Mode

Try **Moderate** in the first step of [Guided Setup](../configuration/index.md#guided-setup) if you pay per request or want fewer generations on a local device. It works with FIM, Responses and Anthropic Messages. It does not set a spending limit or switch your model, service tier, context or token budget.

```json
{
  "openInline.economyMode": "moderate"
}
```

| Mode | Automatic timing | In-memory cache limit |
| --- | --- | --- |
| `off` (default) | Existing typing delay only | 8 suggestions · 30 seconds |
| `moderate` | Aim for a 195 ms pause during continuous typing. Request sooner at common boundaries such as a space or a dot. | 32 suggestions · 2 minutes |
| `aggressive` | Aim for a 275 ms pause during continuous typing. Skip automatic requests immediately after large edits and repeated blank lines. | 64 suggestions · 2 minutes |

Cache limits apply only when **Completion Cache** is enabled. Changing modes preserves your [cross-editor and partial reuse](#context-and-reuse) settings. Both default to off.

The pause starts at the edit. Time VS Code already waited counts toward it. Backspacing or dismissing a suggestion can increase the pause. A configured `debounceMs` still sets the minimum delay after the editor asks. Matching cached answers and active streams bypass the typing delay.

Both savings modes avoid new requests when moving the cursor without editing. Escape pauses automatic requests at the same position for two seconds. With Completion Cache on, OpenInline also remembers a recent empty or filtered answer at the same unchanged position for five seconds. Failures do not count as empty answers. **OpenInline: Trigger Completion** bypasses these pauses. A matching positive suggestion can still be reused.

Check **New requests** in the dashboard. Under **Diagnostics**, compare **Cancelled during typing delay** with **Skipped by Economy Mode**. The second count covers explicit skips, such as a recent empty answer. Neither count is a dollar estimate. For tighter control over spend, set `openInline.autoTrigger` to `false` and request suggestions manually.

## Tune one thing at a time

1. **Slow first request.** A server may need to load weights. Optional `warmUpModel` sends a fixed one-token request when a supported editor is active. It can incur charges even in manual mode.
2. **Slow first text on every request.** Try `compact` context. Larger prompts take more work to process. A remote server also adds network latency. Compare similar prompts on the same endpoint.
3. **Fast first text but slow offers.** For code, reduce `maxTokens` or choose `singleLine`. For [Markdown](../configuration/languages.md#markdown), reduce `markdownMaxTokens`. For an unwanted second statement in Go, try [adaptive stopping](../configuration/behavior.md#when-to-stop-a-suggestion). Explicit multiline mode still respects marker and repeated-code guards.
4. **Many cancelled requests.** Try `openInline.debounceMs` set to `150`. This waits 150 ms before a new automatic request. Manual requests and matching suggestions skip the delay.
5. **Timeouts.** Check server load and the model first. `timeoutMs` covers generation. Typing delay and definition lookup happen before that timer starts.

Keep metrics on and change one of the other settings at a time.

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

A shorter prefix can drop a declaration. A shorter suffix can hide the next statement. If Go definitions are missing, check `gopls` and look for definition timeouts in the dashboard. Try increasing `openInline.lookupMs` before expanding both windows.

With `openInline.completionCache` enabled, typing the start of a suggestion can reuse the rest of the stream. The default cache holds up to 8 suggestions in memory for 30 seconds each. [Economy Mode](#economy-mode) increases those limits. Revisiting a suggestion moves it to the front of the cache without restarting its timer. Switching editors clears the cache by default.

Three experimental options require this cache. All default to off.

- `openInline.resumePartialCompletions` remembers the last position where OpenInline offered a remainder after you typed or accepted part of a suggestion. Return to that position in the same editor to reuse the rest, even after requesting a suggestion elsewhere. The text on both sides must match. If the read window covers only part of the file, the document version must also match. Switching tabs clears this partial position.
- `openInline.crossEditorCache` lets you return to the same cursor in an unchanged file without starting another request. Only completed suggestions without related definitions qualify. In large files, OpenInline checks the same window of text it used for the original suggestion. Switching editors still cancels active generation. Closing documents or changing Go dependencies can discard saved results.
- `openInline.streamHandoff` gives a pending stream up to 8 ms to catch up when you type one character before its first visible text arrives. It can save a request if that character matches. A wrong guess can delay a fresh request. The extra wait applies at most once every 300 ms and never delays a manual request.

These settings control reuse in VS Code. The server can also cache previous prompts. See the separate controls for [oMLX](../providers/omlx.md#prompt-caching) and [llama.cpp](../providers/llama-cpp.md#optional-server-tuning).


[Compare editor optimizations](reuse.md) · [Find a model for your workload](index.md)
