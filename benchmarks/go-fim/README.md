# OpenInline Go FIM on oMLX 0.8.5

[Results and interpretation](https://docs.openinline.dev/performance/go-fim/) · [oMLX setup](https://docs.openinline.dev/providers/omlx/)

| Prerelease | Per-gap records | Additional checks |
| --- | --- | --- |
| 1.5B v0.1.0 | [go.tsv](go.tsv) | [checks.json](checks.json) |
| 7B v0.1.0-rc1 | [go-7b.tsv](go-7b.tsv) | [checks-7b.json](checks-7b.json) |

## Model IDs in the records

### 7B v0.1.0-rc1

We verified the [7B release files](https://huggingface.co/collections/OpenInline/openinline-go-fim-7b-6b1dde33d5c4f52b0228a924) against their tagged SHA-256 manifests. Each `-lora` run loaded the same [7B adapter](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-LoRA/tree/664170b8b4e8dc09780b6016566d25180ce5febe) on the indicated base. The fused models ran alone.

| ID | Weights |
| --- | --- |
| `public4`, `public4-lora` | [MLX Community Qwen2.5-Coder 7B Base 4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-4bit/tree/cab20e400ce53ba487d9403ad7fddc3db793277b) |
| `public8`, `public8-lora` | [MLX Community Qwen2.5-Coder 7B Base 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-8bit/tree/e7a14c151ced7fe168489d7eaf6c6525c9181c12) |
| `ref8`, `ref8-lora` | Separate MLX affine 8-bit conversion of [Qwen2.5-Coder 7B Base](https://huggingface.co/Qwen/Qwen2.5-Coder-7B/tree/0396a76181e127dfc13e5c5ec48a8cee09938b02), group size 64 |
| `fused4` | [OpenInline Go FIM 7B MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-4bit/tree/20d4ff09e917319be32f09e177cb417a821572de) |
| `fused8` | [OpenInline Go FIM 7B MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-MLX-8bit/tree/3dce2e6564466f87eb2d06588a37f94108763d3d) |
| `bf16` | [OpenInline Go FIM 7B BF16](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Go-FIM-BF16/tree/b833a0029ef39c2678dd65352931f6ea0adbfd01) |

### 1.5B v0.1.0

Both adapter runs used the [Go LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA/tree/v0.1.0) from the **OpenInline Go FIM 1.5B v0.1.0 prerelease**. The standalone run used the [fused MLX 8-bit checkpoint](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit/tree/v0.1.0) from the same prerelease. The table links to the revisions checked during benchmarking. All nine runtime files matched the SHA-256 checksums for the tagged releases.

| ID | Weights |
| --- | --- |
| `community` | [MLX Community Qwen2.5-Coder 1.5B Base 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit/tree/3f5e9928d58e9fc4071265862aa220cfd4258ab8) |
| `community-lora` | Same community weights with the [OpenInline Go LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA/tree/14bf856ef3932c7ee11ace5645d1812e3a66a0b2) |
| `fused` | [OpenInline Go FIM MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit/tree/7480f87bfdafef8799137befb98abbb787ed620b), loaded alone |
| `reference` | Model-card control converted from [Qwen2.5-Coder 1.5B Base](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B/tree/df3ce67c0e24480f20468b6ef2894622d69eb73b) to MLX affine 8-bit, group size 64 |
| `reference-lora` | Same reference conversion with the OpenInline Go LoRA |

The reference conversion’s weight file has SHA-256 `87c3faf2dafb603c355c6e375d6918d3c428ccb3a82691e957a59fa62c8e8c84`. The community conversion has different weights. Compare each adapter run with its own base.

## Timing and grading

On December 12, 2026 we used the released [OpenInline 0.6.0](https://github.com/OpenInline/OpenInline/releases/tag/v0.6.0) completion modules and [oMLX 0.8.5](https://github.com/jundot/omlx/releases/tag/v0.8.5) build 4100 with MLX 0.32.5 on an M5 Ultra Mac Studio, 256 GB, macOS 27.2.1. Each configuration used a fresh server with four available slots, one resident model, serial requests and prefix caching off. All adapter runs used the static model setting. No per-request switching was involved.

After warm-up we replayed the [512 repository gaps](../heldout/gaps.tsv) with the Qwen FIM template, responsive context, automatic stopping, temperature zero, a 128-token cap and a three-second timeout. We timed from the start of generation through streaming and stopping over loopback HTTP. First text measures the first nonempty chunk. Timings exclude prompt construction, Go definition lookup and VS Code rendering.

- Use the first run of all 512 gaps for nearest-rank median and p95 latency. A missing first-text time means no text arrived.
- Only the [107 frozen correctness gaps](../heldout/behavior/README.md) have verdicts and two additional timings. Count a confirmed pass by a deadline only if the three insertions match and the median time is within that deadline. The 1.5B runs were stable throughout. In the 7B records, `stable` is 1 for matching completed runs and 0 for BF16 gap 247, which timed out once.
- Verdicts were reused for identical suite, gap, insertion and error status. New alternatives went through the same offline grader. Unverified cases and timeouts remain in the denominator.
- Peak memory is the server’s macOS physical footprint sampled about every 100 ms during the 512-gap replay. It excludes VS Code and other processes. The 1.5B records store bytes and the 7B records store decimal GB.

## Additional checks

The 200 project gaps contain one line and one partial gap from each of 100 projects. Only exact matches count. [HumanEval-X Go](../go-functional/README.md) uses 146 eligible tasks out of 164. One task was inconclusive in each 1.5B run. All eligible tasks received a verdict at 7B.

### 7B

Each model-card configuration ran 1,840 requests, including the same repeats and additional workloads as 1.5B. The community setups ran 1,090 requests each, omitting the 582 regression gaps, 108 other programming-language gaps and 60 Markdown gaps. The 13,560 requests across nine configurations had four timeouts, all on BF16. They affected one case each in the repository, project, regression and other-language sets. Separate ten-second retries completed in 2.66–3.13 seconds. Original scores were retained.

The release comparison covers 1,458 shared Go requests per model-card configuration (512 repository, 582 regression, 164 HumanEval-X and 200 project). The four quantized configurations reproduced every insertion. BF16 matched on 1,453, with a timeout in at least one run on the other five. A separate reverse-order run reproduced all 107 second-pass insertions on each of the five configurations. Its timings are excluded from the deadline counts.

### 1.5B

For the three model-card configurations, the 1,840 comparisons per model cover the 512 gaps, two repeats of 107 gaps, 200 project gaps, 164 HumanEval-X requests, 582 regression gaps, 108 other programming-language gaps and 60 Markdown gaps. We compared final insertion text with earlier development-build captures. The first runs used a newer settings file format, which made 0.8.5 skip profile repair. No profiles were configured. We verified the loaded weights and repeated the 107 cases in reverse model order using the native settings format.

### Fixed-length checks for both sizes

The fixed-length check used four short Go prompts, one warm-up per prompt and eight timed cycles. Each streaming receipt confirmed 32 output tokens with EOS ignored. The median includes prefill and HTTP overhead.
