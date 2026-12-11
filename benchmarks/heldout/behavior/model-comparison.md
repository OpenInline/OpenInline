# Go fill-in-the-middle model comparison

Eight MLX checkpoints completed the same 512 Go gaps on an M5 Ultra Mac Studio with 256 GB of unified memory. The frozen correctness suite covers 107 of those gaps. Each model ran once per gap.

Qwen2.5-Coder 1.5B delivered the most confirmed correct suggestions within 250 ms (44). Its 7B checkpoint reached 56 correct overall and its 14B checkpoint reached 63. Even if every unresolved Mellum or Seed-Coder suggestion passed, neither family would reach 56 on these gaps. All three Qwen2.5 controls reproduced their earlier 512 insertions exactly.

| Model | Confirmed correct / 107 | Ungraded / 107 | Correct within 250 ms / 107 | Full latency p50 / p95 (ms) | First chunk p50 (ms) | Offered / 512 | Timeouts / 512 | Peak server GB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B Q8 | 48 | 0 | 44 | 158.3 / 457.2 | 51.1 | 509 | 0 | 3.32 |
| Qwen2.5-Coder 7B Q4 | 56 | 0 | 15 | 271.3 / 676.7 | 164.1 | 506 | 0 | 5.95 |
| Qwen2.5-Coder 14B Q4 | 63 | 0 | 2 | 456.4 / 1001.8 | 323.0 | 509 | 0 | 10.06 |
| Qwen3.5 Base 4B Q6 | 32 | 0 | 28 | 190.5 / 506.5 | 128.7 | 494 | 0 | 5.89 |
| Qwen3.5 Base 9B Q4 | 35 | 0 | 12 | 262.0 / 487.1 | 198.4 | 504 | 0 | 7.58 |
| Mellum 4B Base Q4 | 44 | 4 | 36 | 205.5 / 680.8 | 121.8 | 504 | 0 | 4.49 |
| Mellum 4B DPO All Q8 | 45 | 4 | 30 | 208.4 / 890.2 | 122.6 | 503 | 0 | 6.49 |
| Seed-Coder 8B Base mixed 3/4-bit | 48 | 2 | 14 | 306.0 / 880.3 | 198.8 | 506 | 0 | 5.49 |

## Paired comparison

All eight checkpoints received conclusive verdicts on the same 98 gaps. The table below counts passing alternatives separately so an implementation can earn credit even when it differs from the reference. Wins and losses compare each model with Qwen2.5-Coder 1.5B on individual gaps.

| Model | Correct / 98 | Reference matches | Passing alternatives | Wins vs. 1.5B | Losses vs. 1.5B |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B Q8 | 43 | 16 | 27 | 0 | 0 |
| Qwen2.5-Coder 7B Q4 | 51 | 24 | 27 | 14 | 6 |
| Qwen2.5-Coder 14B Q4 | 59 | 18 | 41 | 20 | 4 |
| Qwen3.5 Base 4B Q6 | 30 | 14 | 16 | 8 | 21 |
| Qwen3.5 Base 9B Q4 | 32 | 15 | 17 | 9 | 20 |
| Mellum 4B Base Q4 | 41 | 18 | 23 | 9 | 11 |
| Mellum 4B DPO All Q8 | 44 | 23 | 21 | 14 | 13 |
| Seed-Coder 8B Base mixed 3/4-bit | 44 | 18 | 26 | 12 | 11 |

The primary denominator remains 107. Where the grader could not establish a verdict, confirmed correct is a lower bound and the official v1 score is withheld. The paired subset is descriptive and can omit more difficult cases. The per-request file records each inconclusive gap.

## Method

Each checkpoint ran alone on the same oMLX 0.8.5 endpoint, with server caching disabled. Model warm-up and three short Go requests preceded measurement. OpenInline used the responsive context window, automatic multiline stopping, greedy decoding, a 128-token limit and a three-second deadline. The client sent one request at a time in corpus order. Qwen used its native FIM markers. Mellum and Seed-Coder used their respective suffix-first templates.

Full latency runs from request dispatch through extension postprocessing, including empty suggestions and deadline expirations. First chunk uses requests that produced a stream event. Both timings exclude editor debounce and rendering. The 250 ms column counts a success only if the finished insertion passed and arrived within that budget. Offered counts nonempty insertions on all 512 gaps. Peak server memory is the process physical footprint sampled every 100 ms, in decimal GB. It excludes the editor and operating system.

The [frozen v1 grader](README.md) accepts reference-equivalent Go and alternatives that pass the applicable behavioral checks. Compiler failures, incorrect behavior and empty suggestions receive no credit. The cohort was developed while auditing Qwen2.5-Coder outputs. Results describe these Go gaps and checkpoint quantizations. Each latency percentile comes from one warm sweep.

For replay with the [held-out runner](../run.cjs), use `--correctness-v1` and the default template for Qwen. For Mellum or Seed-Coder, set `OPENINLINE_BENCH_FIM_TEMPLATE` to the corresponding value below.

| Family | Template |
| --- | --- |
| Mellum | `<fim_suffix>{{suffix}}<fim_prefix>{{prefix}}<fim_middle>` |
| Seed-Coder | `<[fim-suffix]>{{suffix}}<[fim-prefix]>{{prefix}}<[fim-middle]>` |

## Checkpoints

- [mlx-community/Qwen2.5-Coder-1.5B-8bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit/tree/3f5e9928d58e9fc4071265862aa220cfd4258ab8)
- [mlx-community/Qwen2.5-Coder-7B-4bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-4bit/tree/cab20e400ce53ba487d9403ad7fddc3db793277b)
- [mlx-community/Qwen2.5-Coder-14B-4bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-14B-4bit/tree/1264478535a8d4c2b8d9de90dc79dbf0f98d669d)
- [Robin1333k/Qwen3.5-4B-Base-MLX-6bit](https://huggingface.co/Robin1333k/Qwen3.5-4B-Base-MLX-6bit/tree/dd2480929d3e6ed72fc4f48f10b1ed05122e6489)
- [watword-admin/Qwen3.5-9B-Base-MLX-4bit](https://huggingface.co/watword-admin/Qwen3.5-9B-Base-MLX-4bit/tree/0e5c7f03555025457d5947499f4fe8c9315df784)
- [mlx-community/Mellum-4b-base-4bit](https://huggingface.co/mlx-community/Mellum-4b-base-4bit/tree/19997f008d31a03e223c28e825b6c02e8f5aec74)
- [Pcaocn/Mellum-4b-dpo-all-mlx-8bit](https://huggingface.co/Pcaocn/Mellum-4b-dpo-all-mlx-8bit/tree/7b5b4733b4bbdbf588c53808fbaa01057861bc24)
- [roboalchemist/Seed-Coder-8B-Base-MLX-mixed-3-4](https://huggingface.co/roboalchemist/Seed-Coder-8B-Base-MLX-mixed-3-4/tree/4da3128a09ac1d755bab7a17cf99625c87576014)

The [per-request measurements and verdicts](model-comparison.tsv) use the original gap IDs. A blank verdict identifies a performance-only gap.
