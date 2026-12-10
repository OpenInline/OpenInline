# Published Go results

## OpenInline 0.1.1 preview

These figures come from the [0.1.1 benchmark report](https://github.com/nick-rose-gh/OpenInline/blob/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks/README.md). They describe a warm oMLX 0.8.5 server on an M5 Ultra Mac Studio with 256 GB of memory, one generation slot, server cache disabled and no speculative decoding.

The runs used Qwen2.5-Coder 3B Base, responsive context, automatic stopping, temperature 0.1, a 128-token cap and a 1500 ms generation timeout. Each gap was scored once per checkpoint.

### Current file

The runner removed code at 512 positions in 119 repositories. Timing starts after prompt construction and ends at a local stop or server completion.

| Checkpoint | Median first text | Median completion | p95 | Matched after `gofmt` |
| --- | ---: | ---: | ---: | ---: |
| Official BF16 | 96.5 ms | 218.5 ms | 1091.6 ms | 238/512 |
| MLX Community Q8 | 89.2 ms | 188.8 ms | 760.1 ms | 243/512 |
| MLX Community Q4 | 84.5 ms | 171.1 ms | 638.4 ms | 77/512 |

The Q4 run offered text for 467 of 512 gaps. Its lower median came with far fewer formatted matches. The small difference in matches between BF16 and Q8 in one pass is weak evidence for a quality difference.

### Editor replay

The provider ran in VS Code with `gopls` on 158 gaps from 34 other repositories. These measurements include eligibility and lookup. They exclude editor scheduling and rendering.

| Checkpoint | Median | p95 | Matched after `gofmt` |
| --- | ---: | ---: | ---: |
| Official BF16 | 207.5 ms | 1085.7 ms | 103/158 |
| MLX Community Q8 | 183.4 ms | 767.9 ms | 105/158 |
| MLX Community Q4 | 164.9 ms | 659.2 ms | 29/158 |

The [rapid typing replay](https://github.com/nick-rose-gh/OpenInline/blob/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks/README.md#vs-code-provider-replay) reused 48 of those cases. Four calls arrived 80 ms apart. Only the final call was timed and scored. Do not count these as additional independent gaps.

### Interpret the scores

A formatted match means the entire edited file and original agree after `gofmt`. Parsing, compiling, functional correctness and developer acceptance are different tests. Training exposure cannot be ruled out. The original editor replay workspace is external to the repository.

See the [published records and reproduction steps](https://github.com/nick-rose-gh/OpenInline/tree/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks) and the separate [additional language development tests](https://github.com/nick-rose-gh/OpenInline/blob/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks/languages/README.md).
