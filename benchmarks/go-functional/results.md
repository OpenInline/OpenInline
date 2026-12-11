# Qwen2.5-Coder on functional Go gaps

Warm serial requests on an M5 Ultra Mac Studio with oMLX 0.8.5. The [runner and grading protocol](README.md) use the responsive context window, greedy decoding, a 128-token limit and a three-second deadline.

All three models received the same 164 one-line gaps. The test harness admitted 146 after checking the reference and a failing control at the gap. Only eligible requests contribute to this table.

| Model | Unit tests passed | Passing implementations different after gofmt | Build failures | Test failures | No suggestion | Inconclusive / error | Median / p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1.5B Q8 | 131 / 146 | 18 | 3 | 11 | 0 | 1 | 48 / 117 |
| 7B Q4 | 139 / 146 | 19 | 1 | 6 | 0 | 0 | 95 / 172 |
| 14B Q4 | 134 / 146 | 21 | 2 | 10 | 0 | 0 | 160 / 281 |

On identical functional gaps, 14B gained 4 passes over 7B and lost 9. The cases are short algorithmic functions from a public dataset. Prior training exposure is possible. Absolute latency on these small inputs differs from the long-file repository replay.

Tested checkpoints were [1.5B 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit/tree/3f5e9928d58e9fc4071265862aa220cfd4258ab8), [7B 4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-4bit/tree/cab20e400ce53ba487d9403ad7fddc3db793277b), and [14B 4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-14B-4bit/tree/1264478535a8d4c2b8d9de90dc79dbf0f98d669d). Some CPU-side grading overlapped model inference.

[Per-case verdicts and timings](results.tsv) include excluded cases. [Control results](controls.tsv) show which references compiled and passed and which gaps were exercised.
