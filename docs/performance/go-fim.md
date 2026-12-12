# OpenInline Go FIM on oMLX

We tested the [Go LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-LoRA/tree/v0.1.0) and [fused MLX 8-bit checkpoint](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit/tree/v0.1.0) from the **OpenInline Go FIM 1.5B v0.1.0 prerelease** using the OpenInline 0.6.0 extension and oMLX 0.8.5.

For a new Go setup on Apple silicon, [download the fused 8-bit model](../providers/omlx.md#prepare-the-model-directory). It includes the Go tuning in one checkpoint. If you already use the community Qwen2.5-Coder 1.5B 8-bit base, [attach the Go LoRA](../providers/omlx.md#use-the-lora-with-an-existing-base) to get similar results with a 7.5 MB download.

## What changed for Go?

The fused model finished in **83 ms** at the median, down from **159 ms** for the community base. It returned **54 correct completions within 250 ms**, up from **44**. Both models used about 3.3 GB of server memory at peak.

| Public 1.5B checkpoint | Median | P95 | Correct / 107 | Correct ≤250 ms | Inconclusive |
| --- | ---: | ---: | ---: | ---: | ---: |
| Community base | 158.5 ms | 463.7 ms | 48 | 44 | 0 |
| Community base + Go LoRA | 84.7 ms | 179.8 ms | 55 | 55 | 2 |
| Go FIM (fused) | 82.9 ms | 180.2 ms | 54 | 54 | 3 |

We counted a correct completion as timely if its median time over three runs was at most 250 ms. All 107 insertions per model were stable across runs. The latency columns cover **all 512 gaps** from 119 Go repositories, including requests with no suggestion.

The [107-case correctness suite](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/heldout/behavior) accepts equivalent code and alternatives that pass the applicable checks. Inconclusive cases stay in the denominator. The two tuned setups agreed on 478 of 512 insertions. With only one confirmed pass separating them and several inconclusive cases, choose the format that fits your setup.

## Why did completions finish sooner?

Median time to first text was 51–53 ms across the three setups. The community base returned 85 characters on average, while the tuned models returned 45–46. Shorter suggestions let OpenInline finish earlier.

To compare equal-length responses, we required each model to generate 32 tokens. The fused model and the reference base used in the model cards each took **111 ms** at the median. Adding the LoRA to that base took the median to **117 ms**.

## Why do the model cards show different numbers?

The v0.1.0 model cards use a separate 8-bit conversion of Qwen2.5-Coder 1.5B Base as the reference. That conversion and the [MLX Community download](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit) differed on 61 of 512 insertions before tuning.

| Model-card comparison | Median | P95 | Correct / 107 | Correct ≤250 ms | Inconclusive |
| --- | ---: | ---: | ---: | ---: | ---: |
| Reference base | 158.8 ms | 467.8 ms | 48 | 45 | 1 |
| Reference base + Go LoRA | 85.2 ms | 185.6 ms | 53 | 53 | 4 |
| Go FIM (fused) | 82.9 ms | 180.2 ms | 54 | 54 | 3 |

On the official oMLX 0.8.5 release, each of these three configurations reproduced all 1,840 insertions from its earlier development-build run. This includes repeated requests. The replay used one client and a fixed adapter selection per server.

## Other Go checks

| Configuration | Exact matches on 200 project gaps | HumanEval-X passes / 146 |
| --- | ---: | ---: |
| Community base | 101 | 131 |
| Community base + Go LoRA | 116 | 130 |
| Go FIM (fused) | 117 | 130 |
| Reference base | 100 | 129 |
| Reference base + Go LoRA | 118 | 129 |

We sampled two gaps from each of 100 projects. The tuned models matched the original text more often. Exact matching can miss valid alternatives. On the separate [HumanEval-X Go tests](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/go-functional), scores stayed close and one case per configuration was inconclusive.

## Test setup

We ran the OpenInline 0.6.0 completion code outside VS Code on an M5 Ultra Mac Studio with 256 GB of memory, MLX 0.32.5 and [oMLX 0.8.5](https://github.com/jundot/omlx/releases/tag/v0.8.5). Each model was warm. Requests ran serially with prefix caching off, the Qwen FIM template, responsive context, automatic stopping, temperature zero and a 128-token limit. Times include streaming and stopping. Model loading, editor rendering, typing delay and Go definition lookup are excluded.

[Benchmark records and revisions](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/go-fim) · [Larger models](results.md#go-correctness-and-latency) · [In-editor measurements](editor.md)
