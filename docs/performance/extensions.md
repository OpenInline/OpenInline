# Go autocomplete in VS Code

With Qwen2.5-Coder 1.5B 8-bit on oMLX, OpenInline returned the most confirmed correct suggestions within 250 ms (43). Twinny returned 41 within that budget and had the lowest median latency (149 ms). All four providers completed the replay without a timeout.

| Extension | Confirmed correct / 107 | Inconclusive | Correct within 250 ms / 107 | Offers / 512 | Median / p95 callback |
| --- | ---: | ---: | ---: | ---: | ---: |
| OpenInline 0.4.0 preview | 48 | 0 | 43 | 509 | 204 / 494 ms |
| Continue 2.0.0 | 43 | 5 | 39 | 501 | 157 / 326 ms |
| Twinny 4.3.28 | 42 | 1 | 41 | 509 | 149 / 315 ms |
| llama.vscode 0.0.80 | 6 | 1 | 6 | 510 | 500 / 524 ms |

We timed 512 Go gaps from 119 repositories and graded the first returned edit on the [107 frozen correctness cases](results.md#go-correctness-and-latency). The grader accepts alternative implementations that pass the applicable checks. An inconclusive grade leaves open whether an insertion works. Continue could tie OpenInline if all five of its inconclusive edits passed.

On the 100 gaps with a conclusive verdict for every provider, OpenInline passed 47, Continue 42, Twinny 41 and llama.vscode 6. Continue solved nine gaps OpenInline missed, and OpenInline solved 14 that Continue missed.

## What the timings cover

Each extension ran separately in VS Code 1.148.0 on an M5 Ultra Mac Studio with 256 GB of memory. Each used the same warmed MLX checkpoint, a 128-token cap, a three-second callback deadline and one oMLX 0.8.5 generation slot with server caching disabled.

A test command called the installed provider in a disposable copy of each extension. The driver opened one incomplete Go file at a time and waited 700 ms for file notifications to settle. Timing started at provider invocation and ended when it returned the edit. It includes context construction, model requests and extension postprocessing. It excludes the wait, typing debounce and ghost-text rendering. These single-cursor runs used no Go language server and did not measure Tab acceptance or rapid typing.

OpenInline reproduced all 512 insertions from the [direct model replay](results.md#go-correctness-and-latency). Median latency was 158 ms in that replay and 204 ms in the editor harness. Both the timing boundary and the loopback request logger differed between runs.

## Provider configuration

| Provider | Configuration for this replay |
| --- | --- |
| OpenInline | Responsive context, automatic stopping, zero debounce, completion cache off |
| Continue | OpenAI autocomplete provider, Next Edit off, zero debounce, result cache off |
| Twinny | CodeQwen template, OpenAI-compatible FIM provider, zero debounce, completion cache off |
| llama.vscode | OpenAI-compatible endpoint with the Qwen FIM template, prefix and suffix settings of 4,096 and 1,024, extra-context ring off, one-entry result cache |

The first three providers sent temperature 0 and made 512 model requests each. llama.vscode’s OpenAI-compatible path sent temperature 0.1 and made 1,021 requests including prefetches. Its returned text contained a literal Qwen padding marker on 275 of 512 gaps. The grader scored those edits as returned. The [native llama.cpp tests](results.md#llamacpp-drafting-and-memory) cover a different server path.

[Per-gap callback times and verdicts](https://github.com/nick-rose-gh/OpenInline/blob/main/benchmarks/heldout/editor/per-gap.tsv) · [Full totals, request counts and inconclusive gap IDs](https://github.com/nick-rose-gh/OpenInline/blob/main/benchmarks/heldout/editor/summary.json)
