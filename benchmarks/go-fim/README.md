# OpenInline Go FIM 1.5B on oMLX 0.8.5

[Results and interpretation](https://docs.openinline.dev/performance/go-fim/) · [oMLX setup](https://docs.openinline.dev/providers/omlx/) · [Go records](go.tsv) · [Additional checks](checks.json)

## Model IDs in the records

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

On December 12, 2026 we used the released [OpenInline 0.6.0](https://github.com/OpenInline/OpenInline/releases/tag/v0.6.0) completion modules and [oMLX 0.8.5](https://github.com/jundot/omlx/releases/tag/v0.8.5) build 4100 with MLX 0.32.5 on an M5 Ultra Mac Studio, 256 GB, macOS 27.2.1. Each configuration used a fresh server with four available slots, one resident model, serial requests and prefix caching off. The two adapter runs used the static model setting. No per-request switching was involved.

After warm-up we replayed the [512 repository gaps](../heldout/gaps.tsv) with the Qwen FIM template, responsive context, automatic stopping, temperature zero, a 128-token cap and a three-second timeout. All requests completed. We timed from the start of generation through streaming and stopping over loopback HTTP. First text measures the first nonempty chunk. Timings exclude prompt construction, Go definition lookup and VS Code rendering.

- Use the first run of all 512 gaps for nearest-rank median and p95 latency. A missing first-text time means no text arrived.
- Only the [107 frozen correctness gaps](../heldout/behavior/README.md) have verdicts and two additional timings. All three insertions matched per gap and configuration. Count a confirmed pass as timely when its middle time is at most 250 ms.
- Verdicts were reused for identical suite, gap, insertion and error status. New alternatives went through the same offline grader. Unverified cases remain in the denominator.
- Peak memory is the server’s macOS physical footprint sampled about every 100 ms during the 512-gap replay. It excludes VS Code and other processes.

## Additional checks

The 200 project gaps contain one line and one partial gap from each of 100 projects. Only exact matches count. [HumanEval-X Go](../go-functional/README.md) uses 146 eligible tasks out of 164. One task was inconclusive in each run.

For the three model-card configurations, the 1,840 comparisons per model cover the 512 gaps, two repeats of 107 gaps, 200 project gaps, 164 HumanEval-X requests, 582 regression gaps, 108 other programming-language gaps and 60 Markdown gaps. We compared final insertion text with earlier development-build captures. The first runs used a newer settings file format, which made 0.8.5 skip profile repair. No profiles were configured. We verified the loaded weights and repeated the 107 cases in reverse model order using the native settings format.

The fixed-length check used four short Go prompts, one warm-up per prompt and eight timed cycles. Each streaming receipt confirmed 32 output tokens with EOS ignored. The median includes prefill and HTTP overhead.
