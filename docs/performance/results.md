---
hide:
  - toc
---

# Historical benchmarks

<a id="model-benchmark-results"></a>

Use the [performance overview](index.md) to choose a model. Versions group related studies. Each study links to the tested commit where the records identify it. Compare rows **within** an experiment. The models, grading fixtures, server settings and timing boundaries changed between releases.

## Recent studies

| Version | What we measured |
| --- | --- |
| 0.13.0 | [Rust FIM](rust-fim.md) and [hosted models](hosted.md) |
| 0.11.0 | [Go FIM](go-fim.md), [Java FIM](java-fim.md){ #java-fim-15b-and-7b }, [Markdown FIM](markdown.md) and [cross-file definitions](reuse.md#cross-file-definitions) |
| 0.10.0 | [Markdown FIM 1.5B](markdown.md#markdown-fim-15b){ #markdown-fim-15b } and [7B](markdown.md#markdown-fim-7b){ #markdown-fim-7b } |
| 0.9.0 | [Partial completions](reuse.md#returning-to-a-partial-suggestion) and [Go Related Types](reuse.md#go-related-types) |
| 0.8.1 | [Go correctness with updated fixtures](go-fim.md#openinline-081) |
| 0.8.0 | [Tab changes](reuse.md#returning-to-a-file) and [typing](reuse.md#typing-and-corrections) |
| 0.6.0 | [Go FIM checkpoints and LoRAs](go-fim.md#openinline-060), [four extensions](extensions.md) and [editor performance](#openinline-060) |

Expand a release for the original tables and test conditions.

## OpenInline 0.6.0

<details markdown="1">
<summary>Go model sizes and oMLX memory</summary>

These [earlier Go tests](go-fim.md#openinline-060) used Go FIM 1.5B v0.1.0 and 7B v0.1.0-rc1. The server ran one model at a time with prompt caching off.

| Model | Server | Weight format | Weights on disk | Peak server memory |
| --- | --- | --- | ---: | ---: |
| OpenInline Go FIM 1.5B | oMLX | MLX 8-bit | 1.64 GB | 3.32 GB |
| Qwen2.5-Coder 1.5B Base | oMLX | MLX 8-bit | 1.64 GB | 3.31 GB |
| OpenInline Go FIM 7B | oMLX | MLX 4-bit | 4.28 GB | 5.97 GB |
| OpenInline Go FIM 7B | oMLX | MLX 8-bit | 8.09 GB | 9.67 GB |
| Qwen2.5-Coder 7B Base | oMLX | MLX 4-bit | 4.28 GB | 5.97 GB |
| Qwen2.5-Coder 7B Base | oMLX | MLX 8-bit | 8.09 GB | 9.66 GB |

</details>

<details markdown="1">
<summary>VS Code callbacks, cancellation, CPU time and memory versus 0.5.2</summary>

OpenInline 0.6.0 used less CPU for longer Go suggestions and [skipped requests cancelled during Go lookup](#go-context-and-cancellation). Typical completion latency barely changed. With each Qwen2.5-Coder model, the two versions returned identical edits on all 512 Go gaps. The median difference in callback time on the same gap was under 1 ms.

### Go

| Qwen2.5-Coder | OpenInline | Correct / 107 | Correct within 250 ms | Offers / 512 | Median / p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| 1.5B Q8 | 0.5.2 | 48 | 48 | 508 | 97 / 442 ms |
| 1.5B Q8 | 0.6.0 | 48 | 47 | 508 | 99 / 445 ms |
| 7B Q4 | 0.5.2 | 56 | 28 | 506 | 238 / 757 ms |
| 7B Q4 | 0.6.0 | 56 | 28 | 506 | 238 / 757 ms |

We timed every gap, including empty results. The [107 frozen cases](#go-correctness-and-latency) accept alternative implementations that pass the applicable checks. One correct 1.5B suggestion crossed the 250 ms threshold, moving from 249.8 to 250.6 ms.

### Markdown

| Qwen2.5-Coder | OpenInline | Exact / 120 | Usable / 120 | Offers / 120 | Median / p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| 1.5B Q8 | 0.5.2 | 54 | 84 | 114 | 45 / 100 ms |
| 1.5B Q8 | 0.6.0 | 54 | 84 | 114 | 44 / 86 ms |
| 7B Q4 | 0.5.2 | 58 | 91 | 118 | 52 / 114 ms |
| 7B Q4 | 0.6.0 | 58 | 91 | 118 | 51 / 111 ms |

The two versions returned identical edits for each model on all 120 gaps. We used 40 documentation examples, 40 notes and 40 reports with a 24-token limit. Usable includes exact answers and alternatives judged accurate and natural in context without edits. [See examples and model-switching results](markdown.md).

### Go context and cancellation

When you keep typing during a definition lookup, OpenInline can cancel the pending completion before sending your code to the server. We cancelled 48 requests per version while the Go type provider was running. **0.5.2 sent 48 requests to the test server. 0.6.0 sent none.** Neither version returned a stale suggestion in these trials. This test deliberately targets one cancellation point. Requests already sent can still consume model time.

We also opened a Go function and its type declaration side by side. Each row gives median lookup time over 60 pairs per version. The second lookup reused a cached location but still checked permissions and read the current file.

| Size of each file | First lookup, 0.5.2 | First lookup, 0.6.0 | Cached location, 0.5.2 | Cached location, 0.6.0 |
| --- | ---: | ---: | ---: | ---: |
| 32 KiB | 0.74 ms | 0.69 ms | 0.29 ms | 0.24 ms |
| 256 KiB | 0.91 ms | 0.81 ms | 0.47 ms | 0.38 ms |
| 480 KiB | 0.90 ms | 0.77 ms | 0.53 ms | 0.45 ms |

All 720 lookups returned the expected declaration within the 20 ms budget. The fixture used a deterministic VS Code type provider, so these results isolate OpenInline's work from `gopls` and model latency.

### Rapid typing in VS Code

We replayed 48 Go sequences per model and version. Each sequence made four calls about 80 ms apart, adding one character each time. The first three count columns show how the 192 calls split between new work, a stream already in progress and a completed suggestion. The last column times only the fourth call.

| Model | OpenInline | New | Stream reuse | Cache hits | Final offers / 48 | Final median / p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1.5B Q8 | 0.5.2 | 86 | 29 | 77 | 48 | 0.5 / 330.6 ms |
| 1.5B Q8 | 0.6.0 | 83 | 31 | 78 | 48 | 0.5 / 396.8 ms |
| 7B Q4 | 0.5.2 | 163 | 11 | 18 | 48 | 260.9 / 829.6 ms |
| 7B Q4 | 0.6.0 | 163 | 11 | 18 | 48 | 258.8 / 821.5 ms |

The 1.5B model often had a matching suggestion ready by the last keystroke. Its median stayed at 0.5 ms, but p95 rose by 66 ms. Four sequences exceeded 250 ms on 0.6.0, up from three on 0.5.2. With 48 sequences, p95 is the third slowest result. None of the 381 calls cancelled while pending returned a late suggestion.

### CPU time and memory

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

#### Longer Go suggestions

We split the Go results by insertion length after reviewing the 1.5B run, then applied the same cutoff to 7B. For suggestions of **128 characters or more**, median host CPU time fell from 14.16 to 13.10 ms on 1.5B (81 cases) and from 13.47 to 11.86 ms on 7B (57 cases). For shorter insertions, the change in each median was below 0.1 ms. This exploratory comparison measures CPU work while the model streams its answer. It does not predict how much sooner a suggestion will appear.

#### Stream processing

OpenInline now prepares the surrounding text once per request and reuses it as chunks arrive. We replayed the same synthetic Go statements through both packages in memory and checked every intermediate preview for equality.

| Text events | Characters | 0.5.2 median | 0.6.0 median |
| ---: | ---: | ---: | ---: |
| 16 | 48 | 0.06 ms | 0.03 ms |
| 64 | 199 | 0.28 ms | 0.10 ms |
| 128 | 407 | 0.83 ms | 0.22 ms |
| 512 | 1,684 | 14.76 ms | 1.37 ms |
| 1,024 | 3,476 | 94.61 ms | 4.35 ms |

These times cover parsing and preview generation for an entire stream. A text event can contain part of a token or several tokens. The last two rows stress long streams. Model inference, network time and editor rendering are excluded. [Run the replay](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.6#streaming-without-inference)

### Setup

We compared 0.5.2 ([`2a24ada`](https://github.com/OpenInline/OpenInline/commit/2a24ada1c0197a0e8cdf1f0fdd0432fa26522371)) with 0.6.0 ([`fd02070`](https://github.com/OpenInline/OpenInline/commit/fd02070c2eb146a0a7c4d23885564447aa356dea)) inside VS Code 1.148.0 on an M5 Ultra Mac Studio with 256 GB of memory. One warmed MLX checkpoint ran at a time on oMLX 0.8.5, with one generation slot, no server prompt cache and [Burst Decode off](../providers/omlx.md#burst-decode-for-short-suggestions). Q8 and Q4 indicate 8-bit and 4-bit model weights.

We split each suite in half and reversed the order of the two versions for the second half. Each callback includes prompt preparation, the local model request and completion filtering. It excludes file setup, typing delay and rendering. We turned off suggestion reuse and cross-file lookup for the single-cursor tables. Each version saw each gap once. Small timing and memory differences can vary between runs.

[Per-gap results and methodology](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.6) · [Compare four VS Code extensions](extensions.md)

</details>

## OpenInline 0.5.0 { #openinline-050-preview }

<details markdown="1">
<summary>Responses API costs, language tests and Twinny timing</summary>

### Responses API results

In OpenInline 0.5.0, each model received the same 107 frozen Go gaps and 60 Markdown gaps. Go scores include reference-equivalent insertions and alternatives that passed the behavioral checks. Markdown scores count usable insertions reviewed in context.

| Model | Go confirmed / 107 | Markdown usable / 60 | Median insertion ready, Go / Markdown | Estimated USD for both suites |
| --- | ---: | ---: | ---: | ---: |
| GPT-6 Luna | 24 | 52 | 655 / 352 ms | $0.016527 |
| GPT-6.1 Terra | 86 | 59 | 952 / 879 ms | $0.148413 |

Two Luna Go requests failed. Estimates cover 165 of 167 Luna requests and all 167 Terra requests. Timing ends when OpenInline has an insertion ready, before editor rendering. The benchmark drained streams for final usage, while interactive requests can close early. [Methodology, per-case grades and cost breakdown](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/openai#frozen-go-and-fixed-markdown-comparison)

#### Local Qwen3.5 in Responses mode

The instruction-tuned Qwen3.5 4B 6-bit and 9B 4-bit checkpoints ran on oMLX’s local Responses endpoint with thinking off. Using OpenInline’s shared prompt, they passed **2 and 9 of 107 Go gaps** respectively. Three further 4B insertions were inconclusive. On Markdown, they produced **22 and 36 usable insertions out of 60**. Qwen2.5-Coder 1.5B 8-bit and 7B 4-bit using local FIM passed **48 and 56** Go cases and produced **40 and 42** usable Markdown insertions in the same replay.

Compared with native FIM on the identical instruction-tuned weights, Responses improved Markdown from 8 to 22 usable insertions on 4B and from 16 to 36 on 9B. Go correctness fell from 10 to 2 on 4B and from 29 to 9 on 9B. The 4B Responses model frequently wrapped Go code in Markdown. A worked example largely removed that formatting but gave mixed quality results across the two model sizes. For these workloads, use Qwen2.5-Coder with the default FIM mode. [Checkpoints, timings, memory and prompt comparison](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.5#qwen35-on-the-local-responses-endpoint)

### Additional programming languages

On 108 executable completion gaps, Qwen2.5-Coder 1.5B 8-bit passed 94 and 7B 4-bit passed 98. Each language contributed 27 tests. Two Node.js tests use the same hostname prompt with different inputs in their assertions.

| MLX checkpoint | TypeScript | Node.js | Python | Java |
| --- | ---: | ---: | ---: | ---: |
| 1.5B 8-bit | 25 | 23 | 23 | 23 |
| 7B 4-bit | 23 | 25 | 25 | 25 |

Enable `openInline.additionalLanguages` to try these languages. Results cover small, current-file edits on a warm server. [Cases, assertions and per-gap results](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/languages#openinline-050)

### OpenInline 0.5.0 timing check

We ran OpenInline 0.5.0 ([`78dae85`](https://github.com/OpenInline/OpenInline/commit/78dae858b44204b19b1bb1a942cc334d4fdb9369)) and Twinny on the same 107 gradeable Go gaps with a warmed Qwen2.5-Coder 1.5B 8-bit model. A loopback proxy recorded when each request arrived and when its stream closed.

| Median on 107 gaps | OpenInline | Twinny |
| --- | ---: | ---: |
| Provider callback | 217 ms | 177 ms |
| Invocation to proxy arrival | 4 ms | 6 ms |
| Proxy arrival to stream close | 214 ms | 165 ms |
| Prompt length | 3,812 characters | 2,992 characters |

Most of the timing difference occurred after dispatch. That interval includes model prefill, generation and when each provider decides to stop. The experiment cannot assign the difference to any one of those stages. Both extensions made one model request per gap. Each gap ended at a line boundary, and the harness measured the returned edit before rendering. The [512-gap comparison](extensions.md) covers a different cohort. [Per-gap timings and grades](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.5/editor.tsv)

OpenInline passed 48 cases, including 42 within 250 ms. Twinny passed 42, including 41 within 250 ms, with one further insertion inconclusive. The same 107 cases contributed to both versions’ correctness results.

We repeated the editor run with OpenInline 0.5.0 ([`d586d0a`](https://github.com/OpenInline/OpenInline/commit/d586d0af31af7f6a815b7cb2e2b84fa636aeae1e)) and [oMLX Burst Decode off](../providers/omlx.md#burst-decode-for-short-suggestions), reversing the provider order. The build and run order also changed, so this test cannot isolate the effect of Burst Decode. OpenInline’s median fell from 217 to **164 ms** and Twinny’s from 177 to **151 ms**. OpenInline still passed 48 and Twinny 42, with 44 and 42 correct within 250 ms. OpenInline’s p95 was 501 ms versus 486 ms in the first run, so the median improvement did not carry through to the slowest cases. [Per-gap timings with Burst Decode off](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.5/editor-off.tsv)

To isolate the prompt, we captured each provider’s 107 prompts from the public fixtures and replayed both sets through OpenInline’s generation and stopping code with Balanced batching. Twinny’s prompts reached first text about 8 ms sooner (46 vs. 55 ms median) and finished about 8 ms sooner (154 vs. 162 ms). They produced 43 confirmed passes with two inconclusive, compared with 48 passes and no inconclusive with OpenInline’s prompts. Only 52 of those 107 Twinny-prompt insertions matched Twinny’s own provider edit. Changing the prompt accounts for part of the latency difference in this replay. The providers also return different edits. [Matched prompt replay](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.5/crossed-prompts.tsv)

</details>

## OpenInline 0.4.0 { #openinline-040-preview }

<details markdown="1">
<summary>Eight MLX checkpoints, guided suggestions and the original extension comparison</summary>

### Go correctness and latency

For measurements inside VS Code, see [OpenInline 0.6.0 versus 0.5.2](#openinline-060) and the [four-extension comparison](extensions.md). The checkpoint replay below runs outside the editor.

In OpenInline 0.4.0, we timed eight MLX checkpoints on the same 512 Go gaps using oMLX 0.8.5 on an M5 Ultra Mac Studio. The frozen correctness suite grades 107 of those gaps. It accepts reference matches and alternative implementations that pass the applicable checks.

| Checkpoint | Confirmed correct / 107 | Inconclusive | Correct within 250 ms / 107 | Median / p95 on 512 requests | Peak server memory |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B Q8 | 48 | 0 | 44 | 158.3 / 457.2 ms | 3.32 GB |
| Qwen2.5-Coder 7B Q4 | 56 | 0 | 15 | 271.3 / 676.7 ms | 5.95 GB |
| Qwen2.5-Coder 14B Q4 | 63 | 0 | 2 | 456.4 / 1001.8 ms | 10.06 GB |
| Qwen3.5 Base 4B Q6 | 32 | 0 | 28 | 190.5 / 506.5 ms | 5.89 GB |
| Qwen3.5 Base 9B Q4 | 35 | 0 | 12 | 262.0 / 487.1 ms | 7.58 GB |
| Mellum 4B Base Q4 | 44 | 4 | 36 | 205.5 / 680.8 ms | 4.49 GB |
| Mellum 4B DPO All Q8 | 45 | 4 | 30 | 208.4 / 890.2 ms | 6.49 GB |
| Seed-Coder 8B Base mixed 3/4-bit | 48 | 2 | 14 | 306.0 / 880.3 ms | 5.49 GB |

The 1.5B checkpoint delivered the most correct suggestions within 250 ms. Mellum 4B Base came closest with 36. Qwen2.5-Coder 14B scored highest overall and used 10.06 GB of server memory. Timings include empty suggestions and exclude editor debounce and rendering. Peak memory is the sampled oMLX process footprint in decimal GB.

The Qwen3.5, Seed-Coder and 14B runs used [`9012bf5`](https://github.com/OpenInline/OpenInline/commit/9012bf52ed0c624993dc0cd8e4841b50605aa9eb). The full comparison lists inconclusive grades separately and compares all eight checkpoints on the 98 gaps with a verdict for every model. [Eight-model results, memory and per-request data](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/heldout/behavior/model-comparison.md) · [Frozen suite and replay instructions](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/heldout/behavior/README.md)

The [four-extension VS Code replay](extensions.md) measures the provider callback with the 1.5B checkpoint. It adds editor-side work to the direct model timing above.

#### Short algorithmic Go tasks

On a separate HumanEval-X replay, 146 of 164 one-line gaps passed the reference and negative controls. Qwen2.5-Coder 7B 4-bit passed 139 of those 146, ahead of 14B 4-bit (134) and 1.5B 8-bit (131, with one inconclusive grade). On the repository gaps above, 14B led instead. The shorter tasks have different prompts and assertions, and public training exposure is possible. [Functional results and per-case verdicts](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/go-functional/results.md)

#### Guided requests

On 24 Go gaps designed to have two plausible completions, a one-time instruction increased reference matches from 3 to 12 with 1.5B and from 4 to 18 with 7B. On 24 Markdown formatting gaps, both models matched 17 with an instruction, a relevant convention and a different example value. Unrelated or conflicting rules could reduce accuracy. OpenInline reads project guidance only for an explicit guided request. [Configure guided suggestions](../configuration/index.md) · [Context, file-summary and project-convention experiments](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/context/README.md)

### Earlier comparison with OpenInline 0.4.0

The original replay used the same gaps with OpenInline 0.4.0 ([`1f0047f`](https://github.com/OpenInline/OpenInline/commit/1f0047f721d5231bf7df35487623dddc2051daff)). It waited 700 ms after opening each file. The [0.6.0 replay](extensions.md) also changed the oMLX batching setting and the test driver. Use the [matched version comparison](#openinline-060) to isolate release changes.

| Extension | Confirmed correct / 107 | Inconclusive | Correct within 250 ms / 107 | Offers / 512 | Median / p95 callback |
| --- | ---: | ---: | ---: | ---: | ---: |
| OpenInline 0.4.0 | 48 | 0 | 43 | 509 | 204 / 494 ms |
| Continue 2.0.0 | 43 | 5 | 39 | 501 | 157 / 326 ms |
| Twinny 4.3.28 | 42 | 1 | 41 | 509 | 149 / 315 ms |
| llama.vscode 0.0.80 | 6 | 1 | 6 | 510 | 500 / 524 ms |

[Per-gap callback times and verdicts](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/heldout/editor/per-gap.tsv) · [Full totals, request counts and inconclusive gap IDs](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/heldout/editor/summary.json)

</details>

## OpenInline 0.2.0 { #openinline-020-preview }

<details markdown="1">
<summary>Base models, servers, prompt caching, stopping and llama.cpp drafting</summary>

We tested OpenInline 0.2.0 on an M5 Ultra Mac Studio with 256 GB of memory. A match means the edited file and original agree after `gofmt`. For BF16, Q8 and Q4, see the [0.1.1 comparison](#openinline-011-preview).

### Base model comparison

We ran four MLX Community 8-bit base models on oMLX 0.8.5. The last row uses ggml-org’s Q8_0 conversion of Qwen2.5-Coder 1.5B on llama.cpp build 12977. Both servers used one slot, ordinary decoding and no extra prompt cache. OpenInline used `responsive` context, `auto` stopping and a 1,500 ms generation timeout.

Qwen 1.5B, Qwen 7B and IBM Granite 3B Code use Apache 2.0. We included Qwen 3B as a [research-licensed baseline](../models/index.md#model-licenses). Each model ran once per case. Treat small differences cautiously.

On oMLX, Qwen 1.5B returned 236 formatted matches within 250 ms. Qwen 7B returned 96 in that time but matched 34 more references overall. On the 204 gaps both models matched, their median latencies were 154 and 269 ms respectively.

#### Current-file requests

We timed 512 requests from 119 Go repositories after prompt construction. Each row includes all requests, even when the model returned no text. Missing suggestions count as misses. The last column counts formatted matches returned within 250 ms.

| Model | Median | p95 | Offers | Matches | Matches ≤250 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen 1.5B | 161.3 ms | 487.5 ms | 510/512 | 239/512 | 236 |
| Qwen 3B | 187.9 ms | 757.5 ms | 511/512 | 242/512 | 233 |
| Qwen 7B | 311.7 ms | 1080.5 ms | 512/512 | 273/512 | 96 |
| Granite 3B | 287.4 ms | 1001.0 ms | 510/512 | 209/512 | 147 |
| Qwen 1.5B GGUF | 140.2 ms | 541.9 ms | 510/512 | 240/512 | 238 |

#### In VS Code

We replayed 158 different Go gaps from 34 other repositories with `gopls`. Timing includes context lookup and excludes rendering. For 69 gaps, the original package built offline and included the target file. We checked those insertions against the same dependencies. A successful build does not guarantee correct behavior.

| Model | Median | p95 | Offers | Matches | Built |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen 1.5B | 163.8 ms | 504.8 ms | 158/158 | 89/158 | 55/69 |
| Qwen 3B | 185.2 ms | 739.7 ms | 158/158 | 102/158 | 59/69 |
| Qwen 7B | 296.0 ms | 1014.3 ms | 158/158 | 110/158 | 64/69 |
| Granite 3B | 260.3 ms | 1020.8 ms | 155/158 | 88/158 | 45/69 |
| Qwen 1.5B GGUF | 149.5 ms | 606.2 ms | 158/158 | 89/158 | 54/69 |

Granite’s 2,048-token context was too short for three editor prompts. The server rejected them in under 5 ms. We included their timings and counted each as a miss. The median among Granite’s 155 offers was 262 ms. Retrying just those three prompts with `openInline.context` set to `compact` produced three suggestions and one formatted match. The table retains the original results.

#### While typing

We replayed 48 of the editor gaps with four calls 80 ms apart. Each edit added one character and cancelled the previous call. We scored only the last call. It could reuse a suggestion already in memory, so a sub-millisecond result can reflect a cache hit.

| Model | Median | p95 | Offers | Matches | Built |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen 1.5B | 0.5 ms | 362.7 ms | 48/48 | 31/48 | 16/21 |
| Qwen 3B | 125.0 ms | 654.8 ms | 48/48 | 36/48 | 17/21 |
| Qwen 7B | 339.7 ms | 738.5 ms | 48/48 | 35/48 | 21/21 |
| Granite 3B | 217.2 ms | 1003.9 ms | 48/48 | 31/48 | 12/21 |
| Qwen 1.5B GGUF | 0.4 ms | 469.9 ms | 48/48 | 32/48 | 16/21 |

#### Model memory

We sampled each server every 250 ms from startup through the editor tests. The disk column counts only the model weights. We measured peak memory using macOS physical footprint for oMLX and resident set size (RSS) for llama.cpp. RSS includes mapped model files. Compare peaks within the same metric.

| Model | Server | Weight format | Weights on disk | Peak server memory |
| --- | --- | --- | ---: | ---: |
| Qwen2.5-Coder 1.5B Base | oMLX | MLX 8-bit | 1.64 GB | 3.27 GB |
| Qwen2.5-Coder 3B Base | oMLX | MLX 8-bit | 3.28 GB | 4.84 GB |
| Qwen2.5-Coder 7B Base | oMLX | MLX 8-bit | 8.09 GB | 9.68 GB |
| IBM Granite 3B Code Base | oMLX | MLX 8-bit | 3.70 GB | 5.78 GB |
| Qwen2.5-Coder 1.5B Base | llama.cpp | GGUF Q8_0 (8-bit) | 1.65 GB | 2.07 GB |

[Checkpoint revisions, per-request records and methodology](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/README.md#base-models-for-go-completion)

### Server comparison

For this server comparison and the cache, stopping and drafting experiments below, we used [Qwen2.5-Coder 3B Base](../models/index.md#model-licenses) under its research license. We replayed 512 gaps from 119 Go repositories with public Q8 weights, automatic stopping, one request slot and no extra prompt cache. We used [ordinary decoding on oMLX](../providers/omlx.md#prompt-caching) and [n-gram drafting on llama.cpp](../providers/llama-cpp.md#optional-server-tuning). Timings exclude prompt construction and rendering.

| Server | Median | p95 | Matched after `gofmt` |
| --- | ---: | ---: | ---: |
| oMLX (MLX 8-bit) | 189.0 ms | 762.1 ms | 242/512 |
| llama.cpp (GGUF Q8_0) with n-grams | 225.0 ms | 561.5 ms | 247/512 |

oMLX returned 233 matching answers within 250 ms, compared with 207 for llama.cpp. A five-match difference overall in one pass is too small to rank their quality.

llama.cpp had a lower p95 across all requests. On the 235 gaps both servers matched, p95 was 231 ms for oMLX and 280 ms for llama.cpp.

### oMLX prompt caching

We tested oMLX 0.8.5 with its paged cache disabled, a 2 GB SSD cache, and a 2 GB SSD cache with up to 1 GB of extra RAM cache. With caching off, raising the request limit from one to eight made little difference. We sent requests one at a time, so these results apply to sequential use.

| Cache, request limit | First text (median) | Median | p95 | Matches / 512 | Peak memory |
| --- | ---: | ---: | ---: | ---: | ---: |
| Off, 1 | 88.3 ms | 189.0 ms | 762.1 ms | 242 | 4.84 GB |
| Off, 8 | 88.9 ms | 189.2 ms | 765.4 ms | 240 | 4.84 GB |
| SSD, 1 | 160.5 ms | 263.2 ms | 819.3 ms | 245 | 4.87 GB |
| SSD, 8 | 148.6 ms | 257.3 ms | 809.2 ms | 240 | 4.99 GB |
| SSD + RAM, 1 | 161.5 ms | 268.3 ms | 821.1 ms | 241 | 7.22 GB |

Peak memory is the macOS physical footprint of the oMLX process, sampled across the full run including follow-ups. It excludes VS Code and disk storage. The [llama.cpp memory figures](#llamacpp-drafting-and-memory) use a different measure.

### Editing and revisiting files

We bypassed OpenInline’s suggestion cache and added three characters, one at a time, in each of 12 files. Then we revisited the same prompts, cycling through four or twelve files. Each column reports median time to first text across 36 edits.

| Cache, request limit | New edits | Revisit 4 files | Revisit 12 files |
| --- | ---: | ---: | ---: |
| Off, 1 | 106.7 ms | 109.1 ms | 106.9 ms |
| Off, 8 | 106.7 ms | 108.3 ms | 106.9 ms |
| SSD, 1 | 210.2 ms | 47.8 ms | 48.2 ms |
| SSD, 8 | 174.7 ms | 48.4 ms | 49.0 ms |
| SSD + RAM, 1 | 212.9 ms | 52.3 ms | 63.2 ms |

For fresh edits, try disabling the prefix cache. For exact repeats, the SSD cache reduced time to first text. Adding 1 GB of RAM cache raised peak memory from 4.87 to 7.22 GB without reducing median latency in this test. The replay deliberately repeats prompts, so it cannot tell you how often the cache will help in your own projects.

[Per-request records and reproduction steps](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/README.md#stock-servers-and-prompt-caching)

### Go stopping modes

[Adaptive stopping](../configuration/behavior.md#when-to-stop-a-suggestion) can end a suggestion after one complete line in a Go expression. We compared it with `auto` using ordinary decoding on [`ce38ba7`](https://github.com/OpenInline/OpenInline/commit/ce38ba79920d76d4ffdc90423cdeae83f22cab88).

| Test | Gaps | Matches with `auto` | Matches with `adaptive` |
| --- | ---: | ---: | ---: |
| llama.cpp (GGUF Q8_0) | 512 | 247 | 260 |
| oMLX (MLX 8-bit) | 512 | 246 | 252 |
| Go standard library, llama.cpp (GGUF Q8_0) | 384 | 137 | 131 |

We used the 512 current-file gaps during development. On the separate standard-library test, `adaptive` gained six single-statement matches but lost twelve when a gap started mid-statement and included a second statement. Keep `auto` if you often want both lines.

### llama.cpp drafting and memory

With [n-gram drafting](../providers/llama-cpp.md#optional-server-tuning), llama.cpp proposes tokens from earlier in the prompt and checks them with the same model. This separate run used build 12977 on Metal, one slot, automatic stopping and the Q8_0 GGUF. All four runs returned identical suggestions on the same 512 gaps. Of those, 247 matched after formatting.

| Drafting | Extra cache | Median | p95 | Peak server RSS |
| --- | ---: | ---: | ---: | ---: |
| Off | 0 MiB | 231.5 ms | 838.0 ms | 3.78 GB |
| On | 0 MiB | 225.0 ms | 569.7 ms | 3.79 GB |
| On | 256 MiB | 225.8 ms | 569.2 ms | 4.59 GB |
| On | 8,192 MiB | 226.2 ms | 550.6 ms | 14.92 GB |

Most of the benefit came on slow responses. Among matching suggestions alone, p95 fell from 299 to 280 ms with the extra cache off. Timing excludes prompt construction and rendering.

We measured peak resident memory (RSS) across the 512 gaps and 144 follow-up requests. RSS includes mapped model pages. The larger cache helped with exact repeats. When revisiting four prompts, median time to first text was 10 ms with the default cache and 198 ms with it off. Short sessions may use much less memory.

See the [stopping and drafting experiments](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/README.md#go-stopping-modes) and [optional language tests](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/languages/README.md).

</details>

## OpenInline 0.1.1 { #openinline-011-preview }

<details markdown="1">
<summary>Precision, editor replays and rapid typing</summary>

These figures come from the [0.1.1 benchmark report](https://github.com/OpenInline/OpenInline/blob/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks/README.md). They describe a warm oMLX 0.8.5 server on an M5 Ultra Mac Studio with 256 GB of memory, one generation slot, server cache disabled and no speculative decoding.

The runs used [Qwen2.5-Coder 3B Base](../models/index.md#model-licenses) under its research license, responsive context, automatic stopping, temperature 0.1, a 128-token cap and a 1,500 ms generation timeout. Each gap was scored once per checkpoint.

### Current file

The runner removed code at 512 positions in 119 repositories. Timing starts after prompt construction and ends at a local stop or server completion.

| Checkpoint | Median first text | Median completion | p95 | Matched after `gofmt` |
| --- | ---: | ---: | ---: | ---: |
| Official BF16 | 96.5 ms | 218.5 ms | 1091.6 ms | 238/512 |
| MLX Community Q8 | 89.2 ms | 188.8 ms | 760.1 ms | 243/512 |
| MLX Community Q4 | 84.5 ms | 171.1 ms | 638.4 ms | 77/512 |

The Q4 run offered text for 467 of 512 gaps. Its lower median came with far fewer formatted matches. One pass is too little evidence to rank BF16 and Q8 on quality.

The 3B weight files occupied 6.17 GB for BF16, 3.28 GB for Q8 and 1.74 GB for Q4. The corresponding oMLX process footprints peaked at 7.80, 4.81 and 3.39 GB during startup, warm-up and the first 64 gaps. The 0.2.0 model comparison above samples the entire run.

### Editor replay

The provider ran in VS Code with `gopls` on 158 gaps from 34 other repositories. These measurements include eligibility and lookup. They exclude editor scheduling and rendering.

| Checkpoint | Median | p95 | Matched after `gofmt` |
| --- | ---: | ---: | ---: |
| Official BF16 | 207.5 ms | 1085.7 ms | 103/158 |
| MLX Community Q8 | 183.4 ms | 767.9 ms | 105/158 |
| MLX Community Q4 | 164.9 ms | 659.2 ms | 29/158 |

### Rapid typing

The [rapid typing replay](https://github.com/OpenInline/OpenInline/blob/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks/README.md#vs-code-provider-replay) reused 48 of those cases. Four calls arrived 80 ms apart. Only the final call was timed and scored. Do not count these as additional independent gaps.

| Checkpoint | Median | p95 | Matched after `gofmt` |
| --- | ---: | ---: | ---: |
| Official BF16 | 175.9 ms | 1103.9 ms | 34/48 |
| MLX Community Q8 | 130.8 ms | 672.2 ms | 35/48 |
| MLX Community Q4 | 156.0 ms | 629.0 ms | 16/48 |

### Interpret the scores

A formatted match means the entire edited file and original agree after `gofmt`. Parsing, compiling, functional correctness and developer acceptance are different tests. Training exposure cannot be ruled out. The original editor replay workspace is external to the repository.

See the [published records and reproduction steps](https://github.com/OpenInline/OpenInline/tree/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks) and the separate [additional language development tests](https://github.com/OpenInline/OpenInline/blob/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks/languages/README.md).

</details>
