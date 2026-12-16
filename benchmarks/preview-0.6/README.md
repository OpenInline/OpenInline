# OpenInline 0.6.0 measurements

[Version comparison](https://docs.openinline.dev/performance/results/#openinline-060) · [Four extensions in VS Code](https://docs.openinline.dev/performance/extensions/)

We tested the 0.5.2 release and the 0.6.0 preview at `fd02070` on an M5 Ultra Mac Studio with 256 GB of memory. VS Code 1.148.0 ran each provider in an isolated profile. A separate, warmed oMLX 0.8.5 process served one local checkpoint at a time, with a single generation slot, server caching disabled and Burst Decode off.

We used MLX Community's [Qwen2.5-Coder 1.5B 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit/tree/3f5e9928d58e9fc4071265862aa220cfd4258ab8) and [7B 4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-4bit/tree/cab20e400ce53ba487d9403ad7fddc3db793277b). Continue, Twinny and llama.vscode used the 1.5B model. The records contain measurements and insertion hashes. They omit prompts, source files, generated text and local paths.

## Single-cursor replay

[Per-gap callbacks](callbacks.tsv) · [Process samples summarized by run](processes.tsv)

A test command in a disposable copy of each extension invoked its inline completion provider with an automatic trigger. We opened one incomplete file at a time, set the cursor, waited 100 ms and let outstanding proxy requests drain before timing. The first three Go warm-ups in each profile are excluded.

- For the version comparison (`go` and `md`), each version processed two blocks of 256 Go gaps and two blocks of 60 Markdown gaps per model. Each block used a fresh profile. For 1.5B, the order within each suite was 0.5.2 then 0.6.0 for the first half and the reverse for the second. For 7B we reversed that order.
- For the four-provider replay (`comparison`), each extension ran all 512 Go gaps in a single profile. We ran Twinny, Continue and llama.vscode in that order on the warmed 1.5B server. After the version and typing tests, we restarted and warmed the same checkpoint for a continuous OpenInline 0.6.0 run. This gives all four extension hosts the same number of file changes. Server memory can still depend on run order.
- We disabled automatic scheduling, debounce, cross-file lookup and suggestion reuse for the OpenInline replay. We used responsive context, automatic stopping, temperature zero, 128 Go tokens and 24 Markdown tokens. The [provider settings](https://docs.openinline.dev/performance/extensions/#provider-configuration) describe differences between extensions.
- `callback_ms` starts at invocation and ends at the provider response, including empty returns. The three-second deadline, local request logger and machine were common to all providers. File setup, ghost text rendering and acceptance are outside the timer. Reported percentiles use nearest rank.
- We applied the first item's replacement range and checked the surrounding text. `edit_sha256` hashes the UTF-8 insertion including whitespace. `characters` counts Unicode code points. `requests` counts completion calls at the loopback proxy, including prefetches. A gap can have zero or multiple requests.

### Scoring

Only the [107 frozen Go cases](../heldout/behavior/README.md) contribute to correctness. We checked the pinned input and test digests and reused existing verdicts for identical insertions at the same gap. New insertions went through the same Go grader. A blank grade on a Go row means the gap is timing-only. An inconclusive verdict gives no credit and leaves the case in the denominator.

The 120 Markdown cases combine [short examples](../markdown/cases.json), [passages](../markdown/passages.json) and [holdouts](../markdown/holdout.json). An exact reference match or a complete, accurate alternative that fits without editing counts as usable. All nonempty alternatives matched previously reviewed gap and insertion pairs. Usability reflects those judgments. We did not measure user acceptance.

### CPU and memory

The extension host includes VS Code services and the replay driver. The server measurements cover the oMLX process. Neither measurement isolates an individual extension's allocations or counts GPU time.

- `host_callback_cpu_ms` is the change in extension-host user plus system CPU time during each callback, measured with Node's `process.cpuUsage()`. It excludes time spent waiting for the model when the process is idle.
- We sampled macOS process counters with `proc_pid_rusage` about every 50 ms. Each process window brackets the first measured invocation through the last return. CPU totals use the machine's timebase to convert elapsed CPU ticks to milliseconds. They include file setup and background work between requests. Divide the sum of a process's CPU totals by the sum of gaps to compare CPU time per gap.
- Peak memory is the largest sampled physical footprint across the relevant blocks. The data also includes resident set size for reference. Values in MB and GB use decimal units. Samples can miss short spikes. Do not add the process peaks or interpret them as minimum RAM requirements.

## Streaming without inference

[Stream samples](stream.tsv) · [Replay script](stream.cjs)

Unpack both VSIX files into separate directories and pass their `extension` directories to the script. It runs the packaged generation code against an in-memory event stream. No model or VS Code instance is needed.

```sh
node benchmarks/preview-0.6/stream.cjs v052/extension v060/extension
```

The fixture has a 4,096-character prefix, a 1,024-character suffix and four text events per Go statement. The script verifies that every intermediate preview matches. After four warm-up rounds, it alternates version order over 20 measured rounds. Each row is the elapsed or CPU time per stream averaged within that batch. We report the median across rounds on Node.js 22.16.0. Event counts describe server messages, independent of the model's token limit.

## Go lookups and cancellation

[Lookup samples](lookups.tsv) · [Cancellation trials](cancel.tsv)

Two VS Code profiles per version ran in 0.5.2, 0.6.0, 0.6.0, 0.5.2 order. We opened a synthetic Go function and its type declaration side by side, padding both files to approximately 32, 256 or 480 KiB. A registered VS Code type-definition provider returned the declaration in the visible file. This controls for language-server latency. The clock covers OpenInline's context lookup, including the VS Code commands, permission checks and visible-editor fallback. No model ran in this test.

For each size and profile, we discarded five warm-up pairs, then measured 30 pairs. Each pair started with a cleared index and repeated the lookup with the location cached. Both calls used the default 20 ms budget. A hit still requires permission checks and reading the current source.

For the separate cancellation test we used two small files, suggestion reuse enabled and a loopback server that counted completion requests. After two positive controls per profile, we cancelled the provider token as soon as the type-definition provider ran. Each profile repeated that sequence 24 times and observed the server for 65 ms after each callback. This tests one specific cancellation point before dispatch. It does not measure how often that situation occurs while typing.

## Rapid typing

[Typing sequences](typing.tsv) · [Process measurements](typing-processes.tsv)

We replayed the [48 original typing cases](../go-typing.json) in VS Code with each local model. The driver made four automatic provider calls per sequence at 80 ms target intervals. It cancelled any pending call before inserting the next character of the original answer. Each sequence started with a cleared suggestion cache. During a sequence, reuse was enabled, debounce was zero and cross-file lookup was off.

The last callback is timed from the fourth invocation, including empty returns. `fresh` counts calls that started new work. `stream` and `cache` count calls that reused a pending or completed suggestion. `proxy_responses` counts completion requests for which the loopback proxy received response headers. A cancellation can happen before that point. We did not infer GPU work or token savings from cancellation counts.
