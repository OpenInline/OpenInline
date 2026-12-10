# Published Go results

## OpenInline 0.2.0 preview

These runs used Qwen2.5-Coder 3B Base on an M5 Ultra Mac Studio with 256 GB of memory. A match means the edited file and original agree after `gofmt`. For BF16, Q8 and Q4, see the [0.1.1 comparison](#openinline-011-preview).

### Server comparison

We replayed 512 gaps from 119 Go repositories with public Q8 models, automatic stopping, one request slot and no extra prompt cache. We used [ordinary decoding on oMLX](../providers/omlx.md#prompt-caching) and [n-gram drafting on llama.cpp](../providers/llama-cpp.md#optional-server-tuning). Timings exclude prompt construction and rendering.

| Server | Median | p95 | Matched after `gofmt` |
| --- | ---: | ---: | ---: |
| oMLX 8-bit | 189.0 ms | 762.1 ms | 242/512 |
| llama.cpp Q8_0 with n-grams | 225.0 ms | 561.5 ms | 247/512 |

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

[Per-request records and reproduction steps](https://github.com/nick-rose-gh/OpenInline/blob/main/benchmarks/README.md#stock-servers-and-prompt-caching)

### Go stopping modes

[Adaptive stopping](../configuration/index.md#when-to-stop-a-suggestion) can end a suggestion after one complete line in a Go expression. We compared it with `auto` using ordinary decoding.

| Test | Gaps | Matches with `auto` | Matches with `adaptive` |
| --- | ---: | ---: | ---: |
| llama.cpp Q8_0 | 512 | 247 | 260 |
| oMLX 8-bit | 512 | 246 | 252 |
| Go standard library, llama.cpp Q8_0 | 384 | 137 | 131 |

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

See the [stopping and drafting experiments](https://github.com/nick-rose-gh/OpenInline/blob/main/benchmarks/README.md#go-stopping-modes) and [optional language tests](https://github.com/nick-rose-gh/OpenInline/blob/main/benchmarks/languages/README.md).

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

The Q4 run offered text for 467 of 512 gaps. Its lower median came with far fewer formatted matches. One pass is too little evidence to rank BF16 and Q8 on quality.

### Editor replay

The provider ran in VS Code with `gopls` on 158 gaps from 34 other repositories. These measurements include eligibility and lookup. They exclude editor scheduling and rendering.

| Checkpoint | Median | p95 | Matched after `gofmt` |
| --- | ---: | ---: | ---: |
| Official BF16 | 207.5 ms | 1085.7 ms | 103/158 |
| MLX Community Q8 | 183.4 ms | 767.9 ms | 105/158 |
| MLX Community Q4 | 164.9 ms | 659.2 ms | 29/158 |

### Rapid typing

The [rapid typing replay](https://github.com/nick-rose-gh/OpenInline/blob/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks/README.md#vs-code-provider-replay) reused 48 of those cases. Four calls arrived 80 ms apart. Only the final call was timed and scored. Do not count these as additional independent gaps.

| Checkpoint | Median | p95 | Matched after `gofmt` |
| --- | ---: | ---: | ---: |
| Official BF16 | 175.9 ms | 1103.9 ms | 34/48 |
| MLX Community Q8 | 130.8 ms | 672.2 ms | 35/48 |
| MLX Community Q4 | 156.0 ms | 629.0 ms | 16/48 |

### Interpret the scores

A formatted match means the entire edited file and original agree after `gofmt`. Parsing, compiling, functional correctness and developer acceptance are different tests. Training exposure cannot be ruled out. The original editor replay workspace is external to the repository.

See the [published records and reproduction steps](https://github.com/nick-rose-gh/OpenInline/tree/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks) and the separate [additional language development tests](https://github.com/nick-rose-gh/OpenInline/blob/42db5f3e78611ff3049d5ca86ccba654beecfb2f/benchmarks/languages/README.md).
