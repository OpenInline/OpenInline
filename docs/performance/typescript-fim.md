# TypeScript and TSX completion benchmarks

Start with the **standalone TypeScript FIM 1.5B 8-bit** model for quick suggestions. Its median wait was 77 ms. With about 6 GB available for oMLX, try **standalone 7B 4-bit**. It restored the most edits within 250 ms and passed the most function tests.

Follow the [standalone oMLX setup](../providers/omlx.md#typescript-fim) or choose a LoRA from the [1.5B](https://huggingface.co/collections/OpenInline/openinline-typescript-fim-15b-6b26dacafaec90e5a1f42085) or [7B](https://huggingface.co/collections/OpenInline/openinline-typescript-fim-7b-6b26dacba20210a27c7a93d5) collection. Enable **Additional Languages** and [assign the model](../configuration/models.md#choose-a-model-by-language) to both `typescript` and `typescriptreact` (TSX). With the [oMLX profile files](../providers/omlx.md#profile-files), both use `coder:ts`.

OpenInline [0.13.0](https://github.com/OpenInline/OpenInline/commit/e4f2d1032cb981400155c2d8cc4b44c1f62fa6da) · TypeScript FIM v0.1.0 · oMLX 0.8.5 · M5 Ultra Mac Studio. [Method and results](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/release-0.13/typescript.md)

## How long can you wait?

We removed text at 512 positions in TypeScript and TSX files. **Exact** counts suggestions that restored the original text. **≤250 ms** counts those ready within a quarter of a second. Median and P95 waits include all 512 decisions, even when the extension stayed silent. P95 is the time by which 95% of requests finished. Peak memory covers the server process, including loading.

**Base** is unadapted Qwen2.5-Coder. **+ LoRA** uses a separate adapter that stays active for the entire run. **Fused** includes the tuning in the download. Q4 and Q8 mean 4-bit and 8-bit weights.

| Model | Exact | ≤250 ms | Median | P95 | Peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.5B Base Q8 | 135 | 135 | 83.7 ms | 455.4 ms | 3.32 GB |
| 1.5B Q8 + LoRA | 152 | 152 | 91.1 ms | 181.8 ms | 3.33 GB |
| 1.5B Fused Q8 | 154 | 154 | 77.0 ms | 150.7 ms | 3.26 GB |
| 1.5B Base Q4 | 112 | 112 | 79.3 ms | 389.6 ms | 2.59 GB |
| 1.5B Q4 + LoRA | 138 | 138 | 86.4 ms | 169.1 ms | 2.63 GB |
| 1.5B Fused Q4 | 140 | 140 | 71.6 ms | 137.3 ms | 2.60 GB |
| 7B Base Q8 | 178 | 121 | 237.2 ms | 681.3 ms | 9.62 GB |
| 7B Q8 + LoRA | 190 | 118 | 242.2 ms | 477.8 ms | 9.86 GB |
| 7B Fused Q8 | 189 | 132 | 224.0 ms | 437.6 ms | 9.64 GB |
| 7B Base Q4 | 175 | 148 | 181.1 ms | 420.1 ms | 5.93 GB |
| 7B Q4 + LoRA | 184 | 151 | 192.2 ms | 352.2 ms | 6.10 GB |
| 7B Fused Q4 | 188 | 163 | 174.4 ms | 323.0 ms | 5.94 GB |

**At 150 ms**, the 1.5B fused 8-bit model delivered 150 matches compared with 83 for the 7B fused 4-bit model. **At 250 ms**, the larger model pulled ahead, 163 to 154. The 7B fused 8-bit model restored one more edit overall than the 4-bit version, but 31 fewer by that deadline.

The **TypeScript LoRA on a 7B 4-bit base** delivered 151 matches within 250 ms and passed 100 function tests. See [warm requests with profile switching](#how-fast-are-warm-requests-with-a-lora-profile) for a separate test on oMLX 0.8.8.

## Do alternative solutions count?

The 160 function exercises accept any implementation that passes the TypeScript checks and runtime assertions. They include 40 TSX exercises. **Alternatives** are passing solutions that differed from the reference and are already included in **Passed**. For example, the 7B fused 4-bit model passed 103 exercises, including 52 alternatives.

The TS and TSX columns show how many of the 512 original edits matched exactly in each file type. Equivalent code can miss that mark.

| Model | TS / 384 | TSX / 128 | Passed / 160 | Alternatives |
| --- | ---: | ---: | ---: | ---: |
| 1.5B Base Q8 | 96 | 39 | 66 | 29 |
| 1.5B Q8 + LoRA | 114 | 38 | 83 | 37 |
| 1.5B Fused Q8 | 116 | 38 | 81 | 38 |
| 1.5B Base Q4 | 82 | 30 | 46 | 27 |
| 1.5B Q4 + LoRA | 104 | 34 | 73 | 22 |
| 1.5B Fused Q4 | 105 | 35 | 78 | 30 |
| 7B Base Q8 | 131 | 47 | 95 | 54 |
| 7B Q8 + LoRA | 136 | 54 | 102 | 48 |
| 7B Fused Q8 | 136 | 53 | 101 | 45 |
| 7B Base Q4 | 130 | 45 | 92 | 63 |
| 7B Q4 + LoRA | 134 | 50 | 100 | 49 |
| 7B Fused Q4 | 136 | 52 | 103 | 52 |

The 1.5B fused 8-bit model gained 20 exact matches in plain TypeScript and lost one in TSX compared with its base. The 7B fused 4-bit model improved on both file types, with six more TypeScript matches and seven more TSX matches.

## When should the model stay silent?

**Review suggested names and values.** Even the best result for missing information was only 6 correct stops in 36 cases. By contrast, every fused model left all 96 complete examples alone. Those examples ended in a return or throw, so the result applies to a narrow kind of stopping.

<details markdown="1">
<summary>See context and stopping results for all 12 configurations</summary>

**Evidence** counts exact answers when the required value appeared before or after the cursor. **Intact** and **Missing** count correct decisions to offer nothing when the code was complete or the required fact was absent.

| Model | Evidence / 72 | Intact / 96 | Missing / 36 |
| --- | ---: | ---: | ---: |
| 1.5B Base Q8 | 9 | 93 | 0 |
| 1.5B Q8 + LoRA | 16 | 96 | 3 |
| 1.5B Fused Q8 | 16 | 96 | 2 |
| 1.5B Base Q4 | 7 | 93 | 0 |
| 1.5B Q4 + LoRA | 19 | 96 | 1 |
| 1.5B Fused Q4 | 20 | 96 | 1 |
| 7B Base Q8 | 26 | 96 | 0 |
| 7B Q8 + LoRA | 26 | 96 | 5 |
| 7B Fused Q8 | 26 | 96 | 4 |
| 7B Base Q4 | 24 | 96 | 0 |
| 7B Q4 + LoRA | 23 | 95 | 6 |
| 7B Fused Q4 | 23 | 96 | 5 |

</details>

## How fast are warm requests with a LoRA profile?

In the [OpenInline 0.13.0 profile comparison](index.md#profile-switching), we interleaved 32 short TypeScript gaps with five other languages on oMLX 0.8.8. The table shows warm median waits for those 32 requests. The [full comparison](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/release-0.13/profiles.md) includes peak server memory with all six routes loaded.

| Qwen2.5-Coder | Shared base + LoRA | Standalone |
| --- | ---: | ---: |
| 1.5B 4-bit | 33.8 ms | 23.2 ms |
| 1.5B 8-bit | 33.0 ms | 26.1 ms |
| 7B 4-bit | 49.6 ms | 43.6 ms |
| 7B 8-bit | 69.3 ms | 61.9 ms |

These short examples measure requests on an already loaded model. They exclude TSX, model loading and the time VS Code takes to draw a suggestion. Use the larger test above when choosing between sizes.
