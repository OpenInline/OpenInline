# Go completion benchmarks

<a id="openinline-go-fim-on-omlx"></a>

If you already use **1.5B Base 8-bit**, keep it for short pauses. It passed 48 checks within 250 ms. **Go FIM 1.5B 8-bit** passed 47 and cut the longest waits substantially. If you can wait about 300 ms, try **Go FIM 7B 4-bit**. It passed as many tests overall as 7B 8-bit while using 3.70 GB less peak server memory.

[Set up oMLX](../providers/omlx.md#prepare-the-model-directory) · [Set up llama.cpp](../providers/llama-cpp.md#go-fim) · [Attach a LoRA](../providers/omlx.md#use-the-lora-with-an-existing-base)

OpenInline [0.11.0](https://github.com/OpenInline/OpenInline/commit/7644123fe6d8d316a00c2440c6c2c662bc500650) · Go FIM v0.3.0 · oMLX 0.8.5 · M5 Ultra Mac Studio. [Method and results](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/release-0.11)

[Watch a 7B 4-bit demo in VS Code](index.md#watch-openinline-in-action) to see which suggestions were accepted, edited or dismissed during a simulated coding session.

## Fresh requests

We timed 512 Go gaps per configuration outside VS Code using MLX models on Apple silicon. The timings do not cover GGUF builds. We graded 107 of those gaps with [frozen behavioral checks](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/heldout/behavior). Equivalent implementations can pass. The latency columns include silent results.

The frozen checks left 14 answers across all configurations unresolved. We restored missing source context in separate checks and credited one additional valid alternative on the 7B Q8 base. [Original counts and supplemental checks](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/release-0.11#go)

**Base** is Qwen2.5-Coder without tuning. **+ LoRA** loads the Go adapter on that base. **Fused** includes the tuning in the download. Q4 and Q8 mean 4-bit and 8-bit weights.

| Model | Correct / 107 | ≤250 ms | Median | P95 | Peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.5B Base Q8 | 48 | 48 | 91.3 ms | 456.5 ms | 3.33 GB |
| 1.5B Q8 + LoRA | 49 | 48 | 96.0 ms | 179.1 ms | 3.38 GB |
| 1.5B Fused Q8 | 47 | 47 | 82.7 ms | 155.0 ms | 3.32 GB |
| 1.5B Base Q4 | 42 | 42 | 89.9 ms | 396.3 ms | 2.63 GB |
| 1.5B Q4 + LoRA | 48 | 47 | 91.4 ms | 169.5 ms | 2.63 GB |
| 1.5B Fused Q4 | 46 | 46 | 77.8 ms | 141.9 ms | 2.64 GB |
| 7B Base Q8 | 62 | 21 | 274.3 ms | 1023.2 ms | 9.66 GB |
| 7B Q8 + LoRA | 65 | 21 | 273.5 ms | 489.4 ms | 9.88 GB |
| 7B Fused Q8 | 65 | 28 | 255.1 ms | 462.5 ms | 9.67 GB |
| 7B Base Q4 | 55 | 28 | 228.5 ms | 551.8 ms | 5.97 GB |
| 7B Q4 + LoRA | 64 | 32 | 234.7 ms | 385.1 ms | 6.11 GB |
| 7B Fused Q4 | 65 | 41 | 216.3 ms | 354.9 ms | 5.97 GB |

## How long can you wait?

Each column counts correct suggestions ready by that deadline. We repeated the 107 graded gaps twice more per model and used the median of three attempts. The visible insertion was identical across all three attempts for every graded gap.

| Model | 150 ms | 250 ms | 300 ms | 400 ms | 500 ms | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.5B Fused Q8 | 45 | 47 | 47 | 47 | 47 | 47 |
| 1.5B Fused Q4 | 46 | 46 | 46 | 46 | 46 | 46 |
| 7B Fused Q8 | 5 | 28 | 41 | 60 | 64 | 65 |
| 7B Fused Q4 | 7 | 41 | 58 | 64 | 65 | 65 |

The 1.5B Q8 fine-tune reproduced 264 of 512 original edits, up from 233 on its base. It also cut the 95th percentile from 457 to 155 ms. Matching more original edits didn’t improve the score on the 107 behavioral checks.

Fused 7B Q4 matched 303 original edits against 275 for the base. Of its 65 passing solutions, 32 used an alternative to the reference. The separate 7B Q4 LoRA and the fused model agreed on 463 of 512 visible outcomes, including silence.

## Upgrading from v0.2.0

On this editor suite, **7B 4-bit gained seven passes and lost three** against the previous release. That took it from 61 to 65 correct, with 39 versus 41 ready by 250 ms. Median latency was effectively unchanged at 216 ms. On the [model card’s separate test](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-4bit/tree/v0.3.0), exact matches fell from 280 to 276 out of 507. The improvement depends on the workload.

## Method

The 512 gaps come from 119 repositories. We sent one request at a time with a warm model, responsive context, automatic stopping and a 128-token limit. We disabled prompt caching, completion reuse and definition lookup. The timer covers the streamed request through the final insertion decision. It excludes prompt construction, loading, typing delay and editor rendering.

[Full timings and model fingerprints](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/release-0.11) · [Switch languages in VS Code](index.md#switching-languages-in-vs-code)

## Earlier releases

<details markdown="1">
<summary>OpenInline 0.8.1 · Go FIM 1.5B v0.1.0 and 7B v0.1.0-rc1</summary>

### OpenInline 0.8.1 { #openinline-081 }

We compared 0.8.0 ([`188d992`](https://github.com/OpenInline/OpenInline/commit/188d9920d810dd7930cc5004436f4126ee4ebd2b)) and 0.8.1 ([`69ad3ef`](https://github.com/OpenInline/OpenInline/commit/69ad3ef462bc51f0992c97e7d6dfe997790428b7)) on an M5 Ultra Mac Studio with one warm model. Each version ran once per gap, alternating which ran first. The table shows 0.8.1. The test used responsive context, automatic stopping, a 128-token limit and no prompt cache. [Run details](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.8)

We timed 512 Go gaps per checkpoint outside VS Code with reuse and definition lookup off. We graded 107 of those gaps, including alternative implementations that passed the checks. All 55 correct suggestions from Go FIM 1.5B arrived within 250 ms.

| Model | Median | P95 | Correct / 107 | Correct ≤250 ms |
| --- | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 91.3 ms | 437.8 ms | 48 | 48 |
| Qwen2.5-Coder 7B 4-bit | 228.7 ms | 741.3 ms | 56 | 31 |
| OpenInline Go FIM 1.5B 8-bit | 81.1 ms | 177.4 ms | 55 | 55 |
| OpenInline Go FIM 7B 4-bit | 214.9 ms | 354.0 ms | 65 | 42 |

Every insertion matched the corresponding 0.8.0 result. The [v2 Go tests](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/heldout/behavior#go-correctness-suite-v2) restored missing names in three fixtures. That let us grade three more 1.5B Go FIM answers. One passed and two failed. This explains the change from 54 to 55 correct for the 1.5B fused model.

</details>

<details markdown="1">
<summary>OpenInline 0.6.0 · Community bases, project gaps and HumanEval-X</summary>

### OpenInline 0.6.0 { #openinline-060 }

The **OpenInline 0.6.0** comparison used the original grading fixtures and three runs per graded gap. It also included 7B 8-bit, which passed the most cases overall. Use this table to compare deadlines within that experiment.

Each column counts correct suggestions ready by that deadline on the same 107 Go gaps. The fused checkpoints include the Go tuning in the download.

| Fused model | 150 ms | 250 ms | 300 ms | 400 ms | 500 ms | Correct overall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.5B 8-bit | 51 | 54 | 54 | 54 | 54 | 54 |
| 7B 4-bit | 9 | 42 | 57 | 65 | 65 | 65 |
| 7B 8-bit | 7 | 34 | 41 | 60 | 68 | 69 |

The 1.5B model led at 250 ms. By 300 ms, 7B 4-bit had pulled ahead. OpenInline’s request timeout stayed at three seconds throughout the comparison.

## What changed for Go?

We timed **512 gaps from 119 Go repositories**, including requests with no suggestion. Median and p95 use that full set. The [107-case correctness suite](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/heldout/behavior) accepts equivalent code and alternatives that pass the applicable checks. Inconclusive cases stay in the denominator. A timely pass requires a stable insertion across three runs and a median time within the deadline.

### 7B v0.1.0-rc1

We tested the [7B LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-LoRA/tree/v0.1.0-rc1) on the unadapted MLX Community 4-bit and 8-bit bases. The fused [4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-4bit/tree/v0.1.0-rc1), [8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-8bit/tree/v0.1.0-rc1) and [BF16](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-BF16/tree/v0.1.0-rc1) checkpoints ran on their own.

| 7B model | Median | P95 | Correct / 107 | Correct ≤250 ms | Inconclusive | Peak memory |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 7B community 4-bit | 271.2 ms | 743.6 ms | 56 | 15 | 0 | 5.97 GB |
| 7B community 4-bit + LoRA | 218.1 ms | 362.6 ms | 64 | 40 | 0 | 5.99 GB |
| 7B fused 4-bit | 214.8 ms | 352.6 ms | 65 | 42 | 0 | 5.97 GB |
| 7B community 8-bit | 308.4 ms | 1056.2 ms | 63 | 12 | 3 | 9.66 GB |
| 7B community 8-bit + LoRA | 250.8 ms | 467.1 ms | 67 | 32 | 0 | 9.69 GB |
| 7B fused 8-bit | 247.5 ms | 445.2 ms | 69 | 34 | 0 | 9.67 GB |
| 7B fused BF16 | 376.5 ms | 851.3 ms | 68 | 7 | 1 | 17.02 GB |

If you already have the 7B 4-bit base, the 17.3 MB adapter is a practical alternative. It agreed with the fused 4-bit model on 482 of 512 insertions. They differed by one confirmed pass.

BF16 had four timeouts across all workloads, including one graded repository gap. All four finished on a separate retry with a ten-second limit. The original scores stand. No quantized 7B configuration timed out.

### 1.5B v0.1.0

The [1.5B Go LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA/tree/v0.1.0) and [fused 8-bit checkpoint](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit/tree/v0.1.0) agreed on 478 of 512 insertions. Both used about 3.3 GB at peak.

| Public 1.5B checkpoint | Median | P95 | Correct / 107 | Correct ≤250 ms | Inconclusive |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.5B community 8-bit | 158.5 ms | 463.7 ms | 48 | 44 | 0 |
| 1.5B community 8-bit + LoRA | 84.7 ms | 179.8 ms | 55 | 55 | 2 |
| 1.5B fused 8-bit | 82.9 ms | 180.2 ms | 54 | 54 | 3 |

## Why did completions finish sooner?

The Go fine-tunes tended to stop earlier than their bases. At 1.5B, median time to first text was 51–53 ms across the three public setups. The community base returned 85 characters on average, while the tuned models returned 45–46. At 7B 4-bit the corresponding averages were 69 and 42–43 characters.

In a separate test with exactly 32 generated tokens per request, the 7B community and fused 4-bit checkpoints both delivered about 174 tokens/s. The corresponding 8-bit models delivered about 107 tokens/s. At 1.5B the fused model and the reference base each took 111 ms at the median for 32 tokens. The reference base with the LoRA took 117 ms.

## Why do the model cards show different numbers?

The model cards use separate 8-bit conversions of Qwen2.5-Coder Base as controls. The 1.5B reference and [community download](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit) differed on 61 of 512 insertions before tuning. The 7B release report also used a single timing pass. Here we use the median of three runs per graded gap for both sizes.

| Reference comparison | Median | P95 | Correct / 107 | Correct ≤250 ms | Inconclusive |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.5B reference 8-bit | 158.8 ms | 467.8 ms | 48 | 45 | 1 |
| 1.5B reference 8-bit + LoRA | 85.2 ms | 185.6 ms | 53 | 53 | 4 |
| 1.5B fused 8-bit | 82.9 ms | 180.2 ms | 54 | 54 | 3 |
| 7B reference 8-bit | 306.2 ms | 1038.1 ms | 61 | 10 | 2 |
| 7B reference 8-bit + LoRA | 249.6 ms | 451.6 ms | 69 | 34 | 0 |

The 7B reference with the LoRA and the fused 8-bit model each passed 69 cases and matched each other on 496 of 512 insertions.
The reference base, that base with the LoRA and the two quantized fused models each reproduced all 1,458 outputs shared with their respective 7B release runs. The three 1.5B configurations each reproduced all 1,840 outputs, including repeats.

## Other Go checks

| Configuration | Exact matches on 200 project gaps | HumanEval-X passes / 146 |
| --- | ---: | ---: |
| 1.5B community 8-bit | 101 | 131 |
| 1.5B community 8-bit + LoRA | 116 | 130 |
| 1.5B fused 8-bit | 117 | 130 |
| 1.5B reference 8-bit | 100 | 129 |
| 1.5B reference 8-bit + LoRA | 118 | 129 |
| 7B community 4-bit | 111 | 139 |
| 7B community 4-bit + LoRA | 125 | 139 |
| 7B fused 4-bit | 126 | 138 |
| 7B community 8-bit | 115 | 138 |
| 7B community 8-bit + LoRA | 130 | 139 |
| 7B fused 8-bit | 129 | 139 |
| 7B fused BF16 | 130 | 139 |
| 7B reference 8-bit | 115 | 138 |
| 7B reference 8-bit + LoRA | 130 | 139 |

We sampled two gaps from each of 100 projects. The tuned models matched the original text more often. Exact matching can miss valid alternatives. On the separate [HumanEval-X Go tests](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/go-functional), all 7B configurations passed 138 or 139 cases. One case per 1.5B configuration was inconclusive.

## Test setup

We ran the published OpenInline 0.6.0 completion code ([`806af52`](https://github.com/OpenInline/OpenInline/commit/806af5213821e10961d5159f54972cfdbfa97b2f)) outside VS Code on an M5 Ultra Mac Studio with 256 GB of memory, MLX 0.32.5 and [oMLX 0.8.5](https://github.com/jundot/omlx/releases/tag/v0.8.5). Each model was warm. Requests ran serially with prefix caching off, the Qwen FIM template, responsive context, automatic stopping, temperature zero and a 128-token limit. Times include streaming and stopping. Model loading, editor rendering, typing delay and Go definition lookup are excluded.

[Benchmark records and revisions](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/go-fim) · [Larger models](results.md#go-correctness-and-latency) · [In-editor measurements](results.md#openinline-060)

</details>
