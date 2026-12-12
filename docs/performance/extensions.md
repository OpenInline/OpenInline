# Go autocomplete in VS Code

Each extension saw the same 512 Go gaps from 119 repositories and used Qwen2.5-Coder 1.5B 8-bit. We graded the first edit on the [107 frozen cases](results.md#go-correctness-and-latency). Alternative implementations can pass. An inconclusive verdict means the checks could not establish whether the edit works.

## Extension comparison

| Extension | Confirmed correct / 107 | Inconclusive | Correct within 250 ms / 107 | Offers / 512 | Median / p95 callback |
| --- | ---: | ---: | ---: | ---: | ---: |
| OpenInline 0.6.0 preview | 48 | 0 | 47 | 508 | 97 / 450 ms |
| Twinny 4.3.28 | 42 | 1 | 42 | 509 | 87 / 250 ms |
| Continue 2.0.0 | 43 | 5 | 42 | 501 | 112 / 280 ms |
| llama.vscode 0.0.80 | 6 | 0 | 6 | 510 | 493 / 511 ms |

OpenInline returned the most confirmed correct suggestions within 250 ms (47). Twinny had the lowest median and p95 latency. Continue could tie OpenInline's overall score if all five inconclusive edits were correct.

On the 101 gaps with conclusive grades for all four, OpenInline passed 47, Continue 42, Twinny 41 and llama.vscode 6. Continue solved nine gaps OpenInline missed, and OpenInline solved 14 that Continue missed.

## CPU time and memory

| Extension | Requests | Host CPU / callback | Host peak | Server CPU / gap | Server peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| OpenInline | 512 | 6.20 ms | 172 MB | 123.6 ms | 3.33 GB |
| Twinny | 512 | 7.91 ms | 255 MB | 96.6 ms | 3.31 GB |
| Continue | 512 | 36.74 ms | 1342 MB | 126.7 ms | 2.94 GB |
| llama.vscode | 1022 | 2.15 ms | 177 MB | 824.0 ms | 3.33 GB |

Host CPU is mean CPU time during a callback in the VS Code extension host, including the test driver. Server CPU covers the full replay divided by 512, including prefetch work between callbacks. The memory columns show peak macOS physical footprint sampled roughly every 50 ms. These are process measurements, so the host figure includes background work and excludes the editor window. CPU time excludes GPU work.

## What the timings cover

We used VS Code 1.148.0 on an M5 Ultra Mac Studio with 256 GB of memory. Each extension ran in its own fresh profile for all 512 gaps. One warmed oMLX 0.8.5 slot served the same MLX checkpoint with the server cache and [Burst Decode](../providers/omlx.md#burst-decode-for-short-suggestions) off.

A test command in a disposable extension copy invoked the inline provider at one cursor position per file. The timer includes prompt preparation, model requests and processing the response. It excludes file setup, debounce and rendering. All callbacks, including empty returns, count toward latency. The output cap was 128 tokens and the deadline was three seconds.

This run measures single requests without a Go language server. For [OpenInline 0.6.0 versus 0.5.2](editor.md) we used separate runs that reversed version order halfway through each workload. That comparison also covers rapid typing, cross-file lookup and Markdown.

## Provider configuration

| Provider | Configuration for this replay |
| --- | --- |
| OpenInline | Responsive context, automatic stopping, zero debounce, definition lookup and completion cache off |
| Continue | OpenAI autocomplete provider, Next Edit off, zero debounce, result cache off |
| Twinny | CodeQwen template, OpenAI-compatible FIM provider, zero debounce, completion cache off |
| llama.vscode | OpenAI-compatible endpoint with the Qwen FIM template, prefix and suffix settings of 4,096 and 1,024, extra-context ring off, one-entry result cache |

OpenInline, Continue and Twinny each sent one request per gap at temperature zero. llama.vscode sent non-streaming requests at temperature 0.1 and often prefetched another completion. Its returned edits included a literal Qwen padding marker on 276 gaps. We graded them as returned. The [native llama.cpp tests](results.md#llamacpp-drafting-and-memory) cover a different integration.

[Per-gap timing and correctness data](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.6/callbacks.tsv) · [CPU and memory records](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.6/processes.tsv)

## Earlier comparison with OpenInline 0.4.0

The original replay used the same gaps with OpenInline 0.4.0. It waited 700 ms after opening each file. The new replay also changed the oMLX batching setting and the test driver. Use the [matched version comparison](editor.md) to isolate release changes.

| Extension | Confirmed correct / 107 | Inconclusive | Correct within 250 ms / 107 | Offers / 512 | Median / p95 callback |
| --- | ---: | ---: | ---: | ---: | ---: |
| OpenInline 0.4.0 preview | 48 | 0 | 43 | 509 | 204 / 494 ms |
| Continue 2.0.0 | 43 | 5 | 39 | 501 | 157 / 326 ms |
| Twinny 4.3.28 | 42 | 1 | 41 | 509 | 149 / 315 ms |
| llama.vscode 0.0.80 | 6 | 1 | 6 | 510 | 500 / 524 ms |

[Per-gap callback times and verdicts](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/heldout/editor/per-gap.tsv) · [Full totals, request counts and inconclusive gap IDs](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/heldout/editor/summary.json)

## OpenInline 0.5.0 timing check

We reran OpenInline and Twinny on the same 107 gradeable Go gaps with a warmed Qwen2.5-Coder 1.5B 8-bit model. A loopback proxy recorded when each request arrived and when its stream closed.

| Median on 107 gaps | OpenInline | Twinny |
| --- | ---: | ---: |
| Provider callback | 217 ms | 177 ms |
| Invocation to proxy arrival | 4 ms | 6 ms |
| Proxy arrival to stream close | 214 ms | 165 ms |
| Prompt length | 3,812 characters | 2,992 characters |

Most of the timing difference occurred after dispatch. That interval includes model prefill, generation and when each provider decides to stop. The experiment cannot assign the difference to any one of those stages. Both extensions made one model request per gap. Each gap ended at a line boundary, and the harness measured the returned edit before rendering. The 512-gap table above covers a different cohort. [Per-gap timings and grades](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.5/editor.tsv)

OpenInline passed 48 cases, including 42 within 250 ms. Twinny passed 42, including 41 within 250 ms, with one further insertion inconclusive. The same 107 cases contributed to both versions’ correctness results.

We repeated the editor run with [oMLX Burst Decode off](../providers/omlx.md#burst-decode-for-short-suggestions), reversing the provider order. OpenInline’s median fell from 217 to **164 ms** and Twinny’s from 177 to **151 ms**. OpenInline still passed 48 and Twinny 42, with 44 and 42 correct within 250 ms. OpenInline’s p95 was 501 ms versus 486 ms in the first run, so the median improvement did not carry through to the slowest cases. [Per-gap timings with Burst Decode off](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.5/editor-off.tsv)

To isolate the prompt, we captured each provider’s 107 prompts from the public fixtures and replayed both sets through OpenInline’s generation and stopping code with Balanced batching. Twinny’s prompts reached first text about 8 ms sooner (46 vs. 55 ms median) and finished about 8 ms sooner (154 vs. 162 ms). They produced 43 confirmed passes with two inconclusive, compared with 48 passes and no inconclusive with OpenInline’s prompts. Only 52 of those 107 Twinny-prompt insertions matched Twinny’s own provider edit. Changing the prompt accounts for part of the latency difference in this replay. The providers also return different edits. [Matched prompt replay](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.5/crossed-prompts.tsv)
