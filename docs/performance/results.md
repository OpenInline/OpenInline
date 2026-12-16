# Model benchmark results

For Go on Apple silicon, see [OpenInline Go FIM 1.5B and 7B prerelease benchmarks on oMLX 0.8.5](go-fim.md). The original [eight-checkpoint comparison](#go-correctness-and-latency) below predates the Go fine-tune.

## Java FIM 1.5B and 7B

[OpenInline 0.11.0 on oMLX](java-fim.md) compares Java FIM v0.1.0 with unadapted Qwen2.5-Coder. See how often each model reproduced a real edit, how many suggestions arrived within 250 ms and how many passed executable checks.

## Markdown FIM 1.5B

The [v0.1.0-rc1 writing comparison](markdown.md#markdown-fim-15b) covers 108 new gaps. A separate [VS Code benchmark](markdown.md#speed-and-memory-in-vs-code) measures speed and memory on 90 public gaps with OpenInline 0.10.0 and oMLX 0.8.5. [Results and model revisions](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/markdown/fim-1.5b.md)

## Markdown FIM 7B

See the [comparison with 1.5B on 108 new gaps](markdown.md#writing-quality-across-both-sizes). The earlier [OpenInline 0.10.0 writing comparison](markdown.md#markdown-fim-7b) covers the v0.1.0-rc1 adapter and two fused MLX builds on 120 English gaps. [Results and model revisions](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/markdown/fim-7b.md)

## Responses API results

For the OpenInline 0.5.0 preview, each model received the same 107 frozen Go gaps and 60 Markdown gaps. Go scores include reference-equivalent insertions and alternatives that passed the behavioral checks. Markdown scores count usable insertions reviewed in context.

| Model | Go confirmed / 107 | Markdown usable / 60 | Median insertion ready, Go / Markdown | Estimated USD for both suites |
| --- | ---: | ---: | ---: | ---: |
| GPT-6 Luna | 24 | 52 | 655 / 352 ms | $0.016527 |
| GPT-6.1 Terra | 86 | 59 | 952 / 879 ms | $0.148413 |

Two Luna Go requests failed. Estimates cover 165 of 167 Luna requests and all 167 Terra requests. Timing ends when OpenInline has an insertion ready, before editor rendering. The benchmark drained streams for final usage, while interactive requests can close early. [Methodology, per-case grades and cost breakdown](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/openai#frozen-go-and-fixed-markdown-comparison)

### Local Qwen3.5 in Responses mode

The instruction-tuned Qwen3.5 4B 6-bit and 9B 4-bit checkpoints ran on oMLX’s local Responses endpoint with thinking off. Using OpenInline’s shared prompt, they passed **2 and 9 of 107 Go gaps** respectively. Three further 4B insertions were inconclusive. On Markdown, they produced **22 and 36 usable insertions out of 60**. Qwen2.5-Coder 1.5B 8-bit and 7B 4-bit using local FIM passed **48 and 56** Go cases and produced **40 and 42** usable Markdown insertions in the same replay.

Compared with native FIM on the identical instruction-tuned weights, Responses improved Markdown from 8 to 22 usable insertions on 4B and from 16 to 36 on 9B. Go correctness fell from 10 to 2 on 4B and from 29 to 9 on 9B. The 4B Responses model frequently wrapped Go code in Markdown. A worked example largely removed that formatting but gave mixed quality results across the two model sizes. For these workloads, use Qwen2.5-Coder with the default FIM mode. [Checkpoints, timings, memory and prompt comparison](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.5#qwen35-on-the-local-responses-endpoint)

## Additional programming languages

On 108 executable completion gaps, Qwen2.5-Coder 1.5B 8-bit passed 94 and 7B 4-bit passed 98. Each language contributed 27 tests. Two Node.js tests use the same hostname prompt with different inputs in their assertions.

| MLX checkpoint | TypeScript | Node.js | Python | Java |
| --- | ---: | ---: | ---: | ---: |
| 1.5B 8-bit | 25 | 23 | 23 | 23 |
| 7B 4-bit | 23 | 25 | 25 | 25 |

Enable `openInline.additionalLanguages` to try these languages. Results cover small, current-file edits on a warm server. [Cases, assertions and per-gap results](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/languages#openinline-050)

## Go correctness and latency

For measurements inside VS Code, see [OpenInline 0.6.0 versus 0.5.2](editor.md) and the [four-extension comparison](extensions.md). The checkpoint replay below runs outside the editor.

For the OpenInline 0.4.0 preview, we timed eight MLX checkpoints on the same 512 Go gaps using oMLX 0.8.5 on an M5 Ultra Mac Studio. The frozen correctness suite grades 107 of those gaps. It accepts reference matches and alternative implementations that pass the applicable checks.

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

The full comparison lists inconclusive grades separately and compares all eight checkpoints on the 98 gaps with a verdict for every model. [Eight-model results, memory and per-request data](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/heldout/behavior/model-comparison.md) · [Frozen suite and replay instructions](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/heldout/behavior/README.md)

The [four-extension VS Code replay](extensions.md) measures the provider callback with the 1.5B checkpoint. It adds editor-side work to the direct model timing above.

### Short algorithmic Go tasks

On a separate HumanEval-X replay, 146 of 164 one-line gaps passed the reference and negative controls. Qwen2.5-Coder 7B 4-bit passed 139 of those 146, ahead of 14B 4-bit (134) and 1.5B 8-bit (131, with one inconclusive grade). On the repository gaps above, 14B led instead. The shorter tasks have different prompts and assertions, and public training exposure is possible. [Functional results and per-case verdicts](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/go-functional/results.md)

### Guided requests

On 24 Go gaps designed to have two plausible completions, a one-time instruction increased reference matches from 3 to 12 with 1.5B and from 4 to 18 with 7B. On 24 Markdown formatting gaps, both models matched 17 with an instruction, a relevant convention and a different example value. Unrelated or conflicting rules could reduce accuracy. OpenInline reads project guidance only for an explicit guided request. [Configure guided suggestions](../configuration/index.md) · [Context, file-summary and project-convention experiments](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/context/README.md)

## OpenInline 0.2.0 preview

We tested on an M5 Ultra Mac Studio with 256 GB of memory. A match means the edited file and original agree after `gofmt`. For BF16, Q8 and Q4, see the [0.1.1 comparison](#openinline-011-preview).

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

[Adaptive stopping](../configuration/index.md#when-to-stop-a-suggestion) can end a suggestion after one complete line in a Go expression. We compared it with `auto` using ordinary decoding.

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

## OpenInline 0.1.1 preview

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
