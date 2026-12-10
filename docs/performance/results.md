# Published Go results

## OpenInline 0.2.0 preview

We tested Qwen2.5-Coder 3B Base on an M5 Ultra Mac Studio with 256 GB of memory. We compared stopping modes in the extension and drafting options on the server. The [0.1.1 results](#openinline-011-preview) below compare model precision.

### Go stopping modes

[Adaptive stopping](../configuration/index.md#when-to-stop-a-suggestion) can end a suggestion after one complete line in a Go expression. We compared it with `auto` using ordinary decoding. A match means the edited file and the original were identical after `gofmt`.

| Test | Gaps | Matches with `auto` | Matches with `adaptive` |
| --- | ---: | ---: | ---: |
| llama.cpp Q8_0 | 512 | 247 | 260 |
| oMLX 8-bit | 512 | 246 | 252 |
| Go standard library, llama.cpp Q8_0 | 384 | 137 | 131 |

We used the first 512 gaps during development. On the separate standard-library test, `adaptive` gained six single-statement matches but lost twelve when a gap started mid-statement and included a second statement. Keep `auto` if you often want both lines.

### llama.cpp drafting and memory

With [n-gram drafting](../providers/llama-cpp.md#optional-server-tuning), llama.cpp proposes tokens from earlier in the prompt and checks them with the same model. We used build 12977 on Metal, one slot, automatic stopping and the Q8_0 GGUF. All four runs returned identical suggestions on the same 512 gaps. Of those, 247 matched after formatting.

| Drafting | Extra cache | Median | p95 | Peak server RSS |
| --- | ---: | ---: | ---: | ---: |
| Off | 0 MiB | 231.5 ms | 838.0 ms | 3.78 GB |
| On | 0 MiB | 225.0 ms | 569.7 ms | 3.79 GB |
| On | 256 MiB | 225.8 ms | 569.2 ms | 4.59 GB |
| On | 8,192 MiB | 226.2 ms | 550.6 ms | 14.92 GB |

Most of the benefit came on slow responses. Among matching suggestions alone, p95 fell from 299 to 280 ms with the extra cache off. Timing excludes prompt construction and rendering.

We measured peak resident memory (RSS) across the 512 gaps and 144 follow-up requests. RSS includes mapped model pages. The larger cache helped with exact repeats. When revisiting four prompts, median time to first text was 10 ms with the default cache and 198 ms with it off. Short sessions may use much less memory.

See the [measurements and reproduction steps](https://github.com/nick-rose-gh/OpenInline/blob/cd6b1b2812a64f8469c761485e3dc5b990fdfa58/benchmarks/README.md#go-stopping-modes) and [optional language tests](https://github.com/nick-rose-gh/OpenInline/blob/cd6b1b2812a64f8469c761485e3dc5b990fdfa58/benchmarks/languages/README.md).

## OpenInline 0.1.1 preview

These figures come from the [0.1.1 benchmark report](https://github.com/nick-rose-gh/OpenInline/blob/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks/README.md). They describe a warm oMLX 0.8.5 server on an M5 Ultra Mac Studio with 256 GB of memory, one generation slot, server cache disabled and no speculative decoding.

The runs used Qwen2.5-Coder 3B Base, responsive context, automatic stopping, temperature 0.1, a 128-token cap and a 1,500 ms generation timeout. Each gap was scored once per checkpoint.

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
