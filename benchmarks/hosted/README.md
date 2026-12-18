# Hosted completion measurements

December 18, 2026 · [Results and recommendations](https://docs.openinline.dev/performance/hosted/)

## OpenInline 0.13.0

[Packaged benchmark results](release-0.13.json) cover 3,597 first attempts. The Node 22.16 client used the generation, filtering, transport and pricing modules from the local 0.13.0 VSIX on an M5 Ultra Mac Studio. The measured package had SHA-256 `678aa0e734e5297bed4cc8a80af8df06bff7309b7ae7d0e44d8bdfb4e5a6eb31`. This identifies the development build used for the benchmark. Repackaging can change the hash.

The live results predate the final filtering, cancellation and accounting fixes. We kept the original scores and timings. We replayed the 3,594 saved outputs from requests without errors through both builds, once as whole insertions and once character by character. The updated filters suppressed 12 invalid Go suggestions and repaired a duplicated `return` for both Haiku 5.5 and Sonnet 5.5. Both repairs matched the reference. None of the 3,058 previously successful outputs changed between builds. This replay uses already processed text and cannot reconstruct the original stream timing.

Each of six models ran over HTTPS on 107 [repository gaps](../heldout/behavior/README.md), 146 [Go functions](../go-functional/README.md) and 120 [Markdown gaps](../markdown/README.md). The three Fast models also ran over WebSockets. Two Claude models repeated Markdown at 32 tokens. Every prompt matched its earlier control by digest. The concurrent runs allowed up to three requests per model on Go and two on Markdown. Within each pair we alternated dispatch order by case. Each worker had its own reusable socket with one request in flight. The timeout was 3,000 ms. There were no retries.

- **Scoring.** We used responsive context, the shared infill prompt and limits of 128 tokens for Go and 24 for Markdown unless specified. We reused verdicts only for identical insertions in the same case. Four repository edits needed extra checks. We supplied missing Go declarations in two test fixtures and checked a repeated shutdown for an infinite read loop on a closed channel. We verified the original and incorrect controls. A model reviewer graded 145 new distinct Markdown alternatives with model names hidden and reused 197 earlier judgments.
- **Timing.** All durations are milliseconds. `median` and `p95` cover all attempts from dispatch through the generation decision. `first` is the median time to first text among responses with text. `by500` counts successes within 500 ms. `webSockets` counts actual socket dispatches and `reused` counts requests on an existing connection for either transport.
- **Pricing.** `received` covers only returned receipts. `matched` covers the same 314 prompts across the six primary configurations. `matchedTransport` covers 305 prompts with receipts across all nine 373-request configurations. The table rounds `matched.usd` and the costs in `matched.byPanel` independently to three decimal places in USD. Token buckets are disjoint, including cache writes. We independently recomputed the list-price estimates from token counts and verified dashboard totals and partial coverage. The service may bill requests that stopped before usage arrived.
- **Pairs.** `medianSaved` is the median of individual control times minus variant times. This can differ from subtracting two medians. `gained` and `lost` count changes in correctness or usefulness. Each cost pair covers only its shared receipts. The second request can benefit from the first request’s provider cache.

## Earlier 0.12.0 experiments

[Extension revision](https://github.com/OpenInline/OpenInline/commit/430a8a8ceedc0590f2d0352a05335f406467f12d)

The client used Node 22 on an M5 Ultra Mac Studio. OpenAI and Anthropic ran inference remotely. We used the [shared prompt](../../src/infill.ts), responsive context and the 0.12.0 completion pipeline with test adapters for provider-specific settings and transport. We sent independent requests without conversation history. No API keys, request bodies, model outputs or per-case records are included here.

- [First attempts](first-attempts.json) covers 512 [repository gaps](../heldout/behavior/README.md) with 107 graded, 164 [Go functions](../go-functional/README.md) with 146 graded and 120 [Markdown gaps](../markdown/README.md) with 120 graded. The caps were 128 and 24 tokens for Go and Markdown respectively. Errors and suppressed results count as misses. The second Terra Fast measurement ran alongside Sol.
- [Claude follow-ups](claude.json) compares Opus Fast with Sonnet on the same smaller sample and records the separate Haiku and Sonnet Markdown budget sweep. The base prompt is the original shared prompt. The trailing number in the Markdown keys is the token cap.
- [Paired transports](transport.json) compares fresh HTTPS and WebSocket requests to OpenAI, alternating dispatch order within pairs. Each WebSocket served one outstanding request at a time. Connections started fresh for each panel. We used up to three workers per configuration for Go and two for Markdown.

### Reading the 0.12.0 records

`passed` counts edits that pass the Go behavior checks or meet the Markdown rubric. A model reviewer evaluated alternative Markdown answers without provider labels. `by500` counts successes by 500 ms. `median` and `p95` measure milliseconds from dispatch to the generation decision on all first attempts. Timing excludes debounce and rendering. The timeout was eight seconds.

`matched` covers the same 769 first attempts in each full run. Each of these had a usage receipt in every configuration. The token buckets are disjoint. `input` excludes cache reads and writes. `output` includes billed reasoning. `usd` is a list-price estimate at the measured tier on the test date, before credits. The Claude subset uses each panel’s own receipts. The harness could continue collecting usage after a local stop.

Before the 0.13.0 run, we tested the new filters separately on previously processed Go suggestions. We compared the streamed repair with the exact insertion already graded for the same case and configuration. Of 184 matched failing examples, 110 recovered after fence removal, 10 after keyword repair and 8 after brace repair. Other changes without a matching grade remain unverified. These examples span multiple configurations and repeated gaps. They do not measure the overall pass rate of the new version.
