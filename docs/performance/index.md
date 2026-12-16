# Understand latency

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

**Models & Languages** shows the median lookup time and match rate for each model and language with lookups. Timing covers provider calls and excerpt selection, including any Go fallback. It overlaps other request preparation. If timeouts are frequent, try a small increase to [`lookupMs` for that language](../configuration/index.md#tune-generation-by-language).

## Compare models and languages

Use [Switch to Previous Model](../configuration/index.md#compare-two-models) to try two models on similar edits. The dashboard groups suggestions by model ID and VS Code language ID. It keeps the first 32 combinations separate and groups the rest under **Other models and languages**.

- **Median** and **P95** include reused suggestions. Compare **New** for the median wait on fresh offers. **First text** measures median time to the first chunk from the server.
- **≤150 ms**, **≤250 ms** and **≤500 ms** show the share of offers returned within each deadline. Empty results and cancelled requests are excluded. These percentages measure speed, not correctness.
- **Accepted** includes full suggestions and explicit first-guard choices. An acceptance counts toward the model that produced the offer. Each card also shows reuse, cancellations, timeouts and estimated cost for priced completion requests. Warm-ups count only toward the session estimate.

If two servers use the same model ID, their results for the same language share a card. Reset the session to start a separate comparison.

## Reuse and partial edits

- **Cache and stream matches** counts callbacks that found reusable work, even if later cancelled. **Reused offers** is the share of nonempty suggestions returned through those paths.
- **Estimated wait saved** adds up the difference between each reused offer’s latency and the recent median for fresh offers on that model and language. It requires three prior fresh offers and excludes the overflow group. Slower hits reduce the estimate. **Offers in estimate** shows how many comparisons contributed.
- **First guard only** counts confirmed selections of the shorter Go alternative. **Matching prefix edits** shows the number and total length of multi-character insertions matching the start of a longer cached suggestion. These can include native word acceptance, typing or paste. Single-character edits and replacements are excluded. These counts stay separate from confirmed acceptances.
- **Suppressed suggestions** counts results withheld by a local rule, including a changed prefix. **Empty responses** counts replies with no usable text and no local stop. **Already typed or accepted** means you entered the whole suggestion before the stream finished. It does not count as a confirmed acceptance. For one request, use [Show Last Completion Details](../troubleshooting/index.md#inspect-the-last-completion).

## Manage session statistics

The visible dashboard refreshes once a second. Hiding the panel pauses rendering while collection continues. Turning off metrics clears session data.

The most recently used model and language appear first. Each completion request moves its card to the top, including cache hits. Choose **Sort** to switch to first use, model name, offer count, median latency or acceptance rate.

**Reset session** clears the counters and activity history after confirmation and leaves metrics on. Reset before each trial if you change checkpoints under the same model ID.

**Export anonymous JSON** opens a save dialog. The file contains session totals, elapsed seconds, stop counts and a group for each comparison card in first-use order. It omits individual attempts, timestamps, model and language IDs, document paths, prompts, completions and endpoint details. Review the numbers before sharing them. Small samples and request costs can still reveal usage patterns.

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

The dashboard shows estimated USD for model requests with reported token usage, including warm-ups. Reusing an existing suggestion adds no charge. **Priced requests with usage** shows coverage. A partial total excludes requests without a usable receipt, which can happen when you type again or OpenInline stops a stream early. With no receipts for priced requests, the dashboard shows **Usage unavailable**.

In User Settings, search for `PricePerMillion` to set USD per million tokens for ordinary input, cached reads, 30-minute writes, 12-hour writes and output. A positive rate overrides that category for future requests across models. Zero uses the bundled Standard rate for the selected Luna or Terra model in Responses mode. Other models default to zero. With metrics on and any positive FIM rate, OpenInline requests streaming usage. With all FIM rates at zero or metrics off, it omits that option. A compatible server may send usage with the final text or in a separate frame.

| USD per million tokens | Ordinary input | Cached reads | 30-minute writes | 12-hour writes | Output |
| --- | ---: | ---: | ---: | ---: | ---: |
| GPT-6 Luna | $0.10 | $0.01 | $0.125 | $0.25 | $0.50 |
| GPT-6.1 Terra | $1.00 | $0.05 | $1.25 | $2.50 | $5.00 |

Rates were checked December 11, 2026 and ship with the extension. Writes with unspecified retention use the 30-minute rate. Credits, discounts and service-tier adjustments can change your bill. [OpenAI pricing](https://developers.openai.com/api/docs/pricing)

## Tune one thing at a time

1. **Slow first request.** A server may need to load weights. Optional `warmUpModel` sends a fixed one-token request when a supported editor is active. It can incur charges even in manual mode.
2. **Slow first text on every request.** Try `compact` context. Larger prompts take more work to process. A remote server also adds network latency. Compare similar prompts on the same endpoint.
3. **Fast first text but slow offers.** For code, reduce `maxTokens` or choose `singleLine`. For [Markdown](../configuration/index.md#markdown), reduce `markdownMaxTokens`. For an unwanted second statement in Go, try [adaptive stopping](../configuration/index.md#when-to-stop-a-suggestion). Explicit multiline mode still respects marker and repeated-code guards.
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

With `openInline.completionCache` enabled, typing the start of a suggestion can reuse the rest of the stream. OpenInline also keeps up to four recent suggestions in memory for up to 15 seconds each. Switching editors clears them by default.

Three experimental options require this cache. All default to off.

- `openInline.resumePartialCompletions` remembers the last position where OpenInline offered a remainder after you typed or accepted part of a suggestion. Return to that position in the same editor to reuse the rest, even after requesting a suggestion elsewhere. The text on both sides must match. If the read window covers only part of the file, the document version must also match. Switching tabs clears this partial position. Reuse never extends the original 15-second lifetime.
- `openInline.crossEditorCache` lets you return to the same cursor in an unchanged file without starting another request. Only completed suggestions without related definitions qualify. In large files, OpenInline checks the same window of text it used for the original suggestion. Switching editors still cancels active generation. Closing documents or changing Go dependencies can discard saved results.
- `openInline.streamHandoff` gives a pending stream up to 8 ms to catch up when you type one character before its first visible text arrives. It can save a request if that character matches. A wrong guess can delay a fresh request. The extra wait applies at most once every 300 ms and never delays a manual request.

These settings control reuse in VS Code. The server can also cache previous prompts. See the separate controls for [oMLX](../providers/omlx.md#prompt-caching) and [llama.cpp](../providers/llama-cpp.md#optional-server-tuning).

## Benchmark results

- [OpenInline 0.9.0 benchmarks](insights.md) compare restored and regenerated suggestions and show how Go method selection affects completions.
- [OpenInline 0.8.x benchmarks](reuse.md) measure editor revisits, typing delay, request counts and Go completion quality.
- [OpenInline Go FIM on oMLX](go-fim.md) compares 1.5B and 7B checkpoints, LoRAs and unadapted bases at several latency targets.
- [OpenInline 0.6.0 versus 0.5.2](editor.md) covers latency, CPU time, memory, large Go files and rapid typing.
- [Four extensions in VS Code](extensions.md) compares OpenInline, Continue, Twinny and llama.vscode with the same model.
- [Model benchmarks](results.md) compare speed and Go correctness across checkpoints.
- [Markdown and model switching](markdown.md) covers writing quality and the cost of keeping two models loaded.
