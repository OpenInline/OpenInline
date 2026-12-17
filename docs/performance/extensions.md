# Comparing VS Code extensions

<a id="go-autocomplete-in-vs-code"></a>

This comparison covers the versions in the table. For the published OpenInline 0.11.0 extension, see the [model benchmarks](index.md) and [language switching tests](index.md#switching-languages-in-vs-code).

In the 0.6.0 preview, OpenInline returned the most confirmed correct suggestions within 250 ms. Twinny returned suggestions fastest at both the median and p95.

Each extension saw the same 512 Go gaps from 119 repositories and used Qwen2.5-Coder 1.5B 8-bit. We graded the first edit on the [107 frozen cases](results.md#go-correctness-and-latency). Alternative implementations can pass. An inconclusive verdict means the checks could not establish whether the edit works.

## Extension comparison

| Extension | Confirmed correct / 107 | Inconclusive | Correct within 250 ms / 107 | Offers / 512 | Median / p95 callback |
| --- | ---: | ---: | ---: | ---: | ---: |
| OpenInline 0.6.0 preview | 48 | 0 | 47 | 508 | 97 / 450 ms |
| Twinny 4.3.28 | 42 | 1 | 42 | 509 | 87 / 250 ms |
| Continue 2.0.0 | 43 | 5 | 42 | 501 | 112 / 280 ms |
| llama.vscode 0.0.80 | 6 | 0 | 6 | 510 | 493 / 511 ms |

Continue could tie OpenInline's overall score if all five inconclusive edits were correct.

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

We tested OpenInline 0.6.0 ([`fd02070`](https://github.com/OpenInline/OpenInline/commit/fd02070c2eb146a0a7c4d23885564447aa356dea)) in VS Code 1.148.0 on an M5 Ultra Mac Studio with 256 GB of memory. Each extension ran in its own fresh profile for all 512 gaps. One warmed oMLX 0.8.5 slot served the same MLX checkpoint with the server cache and [Burst Decode](../providers/omlx.md#burst-decode-for-short-suggestions) off.

A test command in a disposable extension copy invoked the inline provider at one cursor position per file. The timer includes prompt preparation, model requests and processing the response. It excludes file setup, debounce and rendering. All callbacks, including empty returns, count toward latency. The output cap was 128 tokens and the deadline was three seconds.

This run measures single requests without a Go language server. For [OpenInline 0.6.0 versus 0.5.2](results.md#openinline-060) we used separate runs that reversed version order halfway through each workload. That comparison also covers rapid typing, cross-file lookup and Markdown.

## Provider configuration

| Provider | Configuration for this replay |
| --- | --- |
| OpenInline | Responsive context, automatic stopping, zero debounce, definition lookup and completion cache off |
| Continue | OpenAI autocomplete provider, Next Edit off, zero debounce, result cache off |
| Twinny | CodeQwen template, OpenAI-compatible FIM provider, zero debounce, completion cache off |
| llama.vscode | OpenAI-compatible endpoint with the Qwen FIM template, prefix and suffix settings of 4,096 and 1,024, extra-context ring off, one-entry result cache |

OpenInline, Continue and Twinny each sent one request per gap at temperature zero. llama.vscode sent non-streaming requests at temperature 0.1 and often prefetched another completion. Its returned edits included a literal Qwen padding marker on 276 gaps. We graded them as returned. The [native llama.cpp tests](results.md#llamacpp-drafting-and-memory) cover a different integration.

[Per-gap timing and correctness data](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.6/callbacks.tsv) · [CPU and memory records](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.6/processes.tsv)

## Earlier comparisons

[Four extensions with OpenInline 0.4.0](results.md#earlier-comparison-with-openinline-040){ #earlier-comparison-with-openinline-040 } · [OpenInline 0.5.0 and Twinny timing](results.md#openinline-050-timing-check){ #openinline-050-timing-check }
