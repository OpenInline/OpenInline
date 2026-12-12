# OpenInline 0.6.0 benchmarks

OpenInline 0.6.0 used less CPU for longer Go suggestions and [skipped requests cancelled during Go lookup](#go-context-and-cancellation). Typical completion latency barely changed. With each Qwen2.5-Coder model, the two versions returned identical edits on all 512 Go gaps. The median difference in callback time on the same gap was under 1 ms.

## Go

| Qwen2.5-Coder | OpenInline | Correct / 107 | Correct within 250 ms | Offers / 512 | Median / p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| 1.5B Q8 | 0.5.2 | 48 | 48 | 508 | 97 / 442 ms |
| 1.5B Q8 | 0.6.0 | 48 | 47 | 508 | 99 / 445 ms |
| 7B Q4 | 0.5.2 | 56 | 28 | 506 | 238 / 757 ms |
| 7B Q4 | 0.6.0 | 56 | 28 | 506 | 238 / 757 ms |

We timed every gap, including empty results. The [107 frozen cases](results.md#go-correctness-and-latency) accept alternative implementations that pass the applicable checks. One correct 1.5B suggestion crossed the 250 ms threshold, moving from 249.8 to 250.6 ms.

## Markdown

| Qwen2.5-Coder | OpenInline | Exact / 120 | Usable / 120 | Offers / 120 | Median / p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| 1.5B Q8 | 0.5.2 | 54 | 84 | 114 | 45 / 100 ms |
| 1.5B Q8 | 0.6.0 | 54 | 84 | 114 | 44 / 86 ms |
| 7B Q4 | 0.5.2 | 58 | 91 | 118 | 52 / 114 ms |
| 7B Q4 | 0.6.0 | 58 | 91 | 118 | 51 / 111 ms |

The two versions returned identical edits for each model on all 120 gaps. We used 40 documentation examples, 40 notes and 40 reports with a 24-token limit. Usable includes exact answers and alternatives judged accurate and natural in context without edits. [See examples and model-switching results](markdown.md).

## Go context and cancellation

When you keep typing during a definition lookup, OpenInline can cancel the pending completion before sending your code to the server. We cancelled 48 requests per version while the Go type provider was running. **0.5.2 sent 48 requests to the test server. 0.6.0 sent none.** Neither version returned a stale suggestion in these trials. This test deliberately targets one cancellation point. Requests already sent can still consume model time.

We also opened a Go function and its type declaration side by side. Each row gives median lookup time over 60 pairs per version. The second lookup reused a cached location but still checked permissions and read the current file.

| Size of each file | First lookup, 0.5.2 | First lookup, 0.6.0 | Cached location, 0.5.2 | Cached location, 0.6.0 |
| --- | ---: | ---: | ---: | ---: |
| 32 KiB | 0.74 ms | 0.69 ms | 0.29 ms | 0.24 ms |
| 256 KiB | 0.91 ms | 0.81 ms | 0.47 ms | 0.38 ms |
| 480 KiB | 0.90 ms | 0.77 ms | 0.53 ms | 0.45 ms |

All 720 lookups returned the expected declaration within the 20 ms budget. The fixture used a deterministic VS Code type provider, so these results isolate OpenInline's work from `gopls` and model latency.

## Rapid typing

We replayed 48 Go sequences per model and version. Each sequence made four calls about 80 ms apart, adding one character each time. The first three count columns show how the 192 calls split between new work, a stream already in progress and a completed suggestion. The last column times only the fourth call.

| Model | OpenInline | New | Stream reuse | Cache hits | Final offers / 48 | Final median / p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1.5B Q8 | 0.5.2 | 86 | 29 | 77 | 48 | 0.5 / 330.6 ms |
| 1.5B Q8 | 0.6.0 | 83 | 31 | 78 | 48 | 0.5 / 396.8 ms |
| 7B Q4 | 0.5.2 | 163 | 11 | 18 | 48 | 260.9 / 829.6 ms |
| 7B Q4 | 0.6.0 | 163 | 11 | 18 | 48 | 258.8 / 821.5 ms |

The 1.5B model often had a matching suggestion ready by the last keystroke. Its median stayed at 0.5 ms, but p95 rose by 66 ms. Four sequences exceeded 250 ms on 0.6.0, up from three on 0.5.2. With 48 sequences, p95 is the third slowest result. None of the 381 calls cancelled while pending returned a late suggestion.

## CPU time and memory

| Workload | Model | OpenInline | Host CPU / callback | Host peak | Server CPU / gap | Server peak |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Go | 1.5B Q8 | 0.5.2 | 6.69 ms | 165 MB | 126.0 ms | 3.32 GB |
| Go | 1.5B Q8 | 0.6.0 | 6.75 ms | 163 MB | 126.2 ms | 3.33 GB |
| Go | 7B Q4 | 0.5.2 | 6.84 ms | 162 MB | 127.0 ms | 5.97 GB |
| Go | 7B Q4 | 0.6.0 | 6.32 ms | 162 MB | 126.8 ms | 5.98 GB |
| Markdown | 1.5B Q8 | 0.5.2 | 5.40 ms | 165 MB | 47.0 ms | 2.44 GB |
| Markdown | 1.5B Q8 | 0.6.0 | 5.87 ms | 167 MB | 45.1 ms | 2.50 GB |
| Markdown | 7B Q4 | 0.5.2 | 5.95 ms | 162 MB | 48.3 ms | 5.28 GB |
| Markdown | 7B Q4 | 0.6.0 | 5.26 ms | 168 MB | 48.0 ms | 5.28 GB |

Host CPU is the average CPU time the VS Code extension host used during a provider call, including the test driver and other host work. Server CPU is total oMLX CPU time over each replay divided by the number of gaps. Neither includes GPU time. CPU time can exceed elapsed time when several cores work in parallel.

Peaks are sampled macOS physical footprints for the two processes separately. The host figure excludes the editor window, and the server figure includes model memory. These peaks can occur at different times. For hardware sizing, see the [memory guide](../providers/index.md#how-much-memory-do-i-need).

### Longer Go suggestions

We split the Go results by insertion length after reviewing the 1.5B run, then applied the same cutoff to 7B. For suggestions of **128 characters or more**, median host CPU time fell from 14.16 to 13.10 ms on 1.5B (81 cases) and from 13.47 to 11.86 ms on 7B (57 cases). For shorter insertions, the change in each median was below 0.1 ms. This exploratory comparison measures CPU work while the model streams its answer. It does not predict how much sooner a suggestion will appear.

### Stream processing

OpenInline now prepares the surrounding text once per request and reuses it as chunks arrive. We replayed the same synthetic Go statements through both packages in memory and checked every intermediate preview for equality.

| Text events | Characters | 0.5.2 median | 0.6.0 median |
| ---: | ---: | ---: | ---: |
| 16 | 48 | 0.06 ms | 0.03 ms |
| 64 | 199 | 0.28 ms | 0.10 ms |
| 128 | 407 | 0.83 ms | 0.22 ms |
| 512 | 1,684 | 14.76 ms | 1.37 ms |
| 1,024 | 3,476 | 94.61 ms | 4.35 ms |

These times cover parsing and preview generation for an entire stream. A text event can contain part of a token or several tokens. The last two rows stress long streams. Model inference, network time and editor rendering are excluded. [Run the replay](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.6#streaming-without-inference)

## Setup

We ran both versions inside VS Code 1.148.0 on an M5 Ultra Mac Studio with 256 GB of memory. One warmed MLX checkpoint ran at a time on oMLX 0.8.5, with one generation slot, no server prompt cache and [Burst Decode off](../providers/omlx.md#burst-decode-for-short-suggestions). Q8 and Q4 indicate 8-bit and 4-bit model weights.

We split each suite in half and reversed the order of the two versions for the second half. Each callback includes prompt preparation, the local model request and completion filtering. It excludes file setup, typing delay and rendering. We turned off suggestion reuse and cross-file lookup for the single-cursor tables. Each version saw each gap once. Small timing and memory differences can vary between runs.

[Per-gap results and methodology](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.6) · [Compare four VS Code extensions](extensions.md)
