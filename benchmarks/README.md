# Completion benchmarks

The [hosted model comparison](hosted/README.md) covers OpenAI and Claude on Go and Markdown, including paired transport timings and matched token costs.

The [editing suite](editing/README.md) checks incremental work on ten small Go programs, including whether OpenInline stays quiet at the end of a file.

The [oMLX 0.8.8 profile comparison](release-0.13/profiles.md) measures memory and latency when switching among five language adapters and the base model.

The [0.13.0 TypeScript and TSX comparison](release-0.13/typescript.md) covers original edits, executable functions, stopping and latency across 12 configurations.

The [0.13.0 Rust comparison](release-0.13/README.md) covers Rust FIM v0.1.0, matched base models and live VS Code checks.

The [0.11.0 release comparison](release-0.11/README.md) covers Go, Java and Markdown with separate adapters, fused models and unadapted controls.

The [0.9.0 checks](preview-0.9/README.md) compare partial completion reuse, fresh generation and Go method selection.

The [0.8.x checks](preview-0.8/README.md) cover live model comparisons, unwanted suggestions, replay of recorded streams, context sizing, typing and Rust fixtures.

The [OpenInline Go FIM replay](https://docs.openinline.dev/performance/go-fim/#openinline-060) compares the 1.5B v0.1.0 and 7B v0.1.0-rc1 prereleases, separate LoRAs and unadapted Qwen2.5-Coder bases on oMLX 0.8.5. [Per-gap results and methodology](go-fim/README.md)

The [0.6.0 editor benchmarks](preview-0.6/README.md) compare two releases and four extensions. They include Go and Markdown latency, CPU time, memory, typing, cancellation and a standalone stream replay.

The [0.5.0 local experiments](preview-0.5/README.md) compare context windows, alternative-language assertions, editor latency and Qwen3.5 in Responses mode.

Use the [Go functional suite](go-functional/README.md) to score alternative implementations with executable tests. The full repository run times 512 gaps. The [0.13.0 hosted comparison](hosted/README.md) runs only the 107 in the [frozen Go correctness suite](heldout/behavior/README.md). The [eight-checkpoint comparison](heldout/behavior/model-comparison.md) reports correct suggestions, latency and peak memory. The [VS Code comparison](https://docs.openinline.dev/performance/extensions/) uses the same gaps with four extensions. The original 0.4.0 [per-gap records](heldout/editor/per-gap.tsv) and [request totals](heldout/editor/summary.json) remain available. Historical reference-match counts below measure reconstruction of the original code.

See the [0.4.0 context experiments](context/README.md) for one-time hints, file outlines and cached summaries.

For writing, compare [Markdown FIM 1.5B](markdown/fim-1.5b.md) and [Markdown FIM 7B](markdown/fim-7b.md). Earlier tests cover [unadapted models](markdown/qwen7.md) and [switching between Go and Markdown](markdown/switching.md).

OpenInline 0.2.0 compares [base models](#base-models-for-go-completion), [stock servers and prompt caching](#stock-servers-and-prompt-caching), [Go stopping modes](#go-stopping-modes) and [llama.cpp memory and drafting](#llamacpp-memory-and-n-gram-drafting). The original oMLX benchmarks below used OpenInline 0.1.1 and two sets of Go source files. The first measures a single request with the current file as context. The second measures the completion provider inside VS Code, including Go definition lookup. The two sets have no repositories in common. The rapid typing replay revisits 48 of the editor cases.

## Base models for Go completion

[Compare the results](https://docs.openinline.dev/performance/results/#base-model-comparison) for three Apache 2.0 models and the Qwen2.5-Coder 3B research baseline. See [model licenses](https://docs.openinline.dev/models/#model-licenses) before choosing a checkpoint for work.

We ran the released OpenInline 0.2.0 code on an M5 Ultra Mac Studio with 256 GB of memory. Each run used a fresh server, one slot, ordinary decoding, no extra prompt cache and a warm-up before measurement. Settings were `responsive` context, `auto` stopping, temperature 0.1, up to 128 new tokens and a 1,500 ms generation timeout. The servers ran one at a time. All conversions were downloaded as published and checked against their pinned files.

| Run | Base checkpoint | Template |
| --- | --- | --- |
| `q15` | [Qwen2.5-Coder 1.5B, MLX 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit/tree/3f5e9928d58e9fc4071265862aa220cfd4258ab8) | `qwen` |
| `q3` | [Qwen2.5-Coder 3B, MLX 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-3B-8bit/tree/131c6c203ff7de21c9307668d102dd6f539dd4f0) | `qwen` |
| `q7` | [Qwen2.5-Coder 7B, MLX 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-8bit/tree/e7a14c151ced7fe168489d7eaf6c6525c9181c12) | `qwen` |
| `ibm3` | [IBM Granite 3B Code, MLX 8-bit](https://huggingface.co/mlx-community/granite-3b-code-base-8bit/tree/6e2b4e99b1edf432f45f6d4e389941b161be7d93) | `starcoder` |
| `cpp15` | [Qwen2.5-Coder 1.5B, GGUF Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-1.5B-Q8_0-GGUF/tree/8be1b8a895a84beea772817caaa71eba6b6e0d07) | `qwen` |

### Reproduce the model comparison

For MLX, start oMLX 0.8.5 with [one slot and the cache off](#server-settings) and only the selected checkpoint in the model directory. For GGUF, use llama.cpp build 12977 on Metal with `-c 8192 -np 1 --cache-ram 0 --seed 4107`. Follow the [512-case instructions](#reproduce-the-512-cases) with the appropriate endpoint and model ID. For Granite, add `--starcoder` after the model ID to use its FIM markers.

Granite’s [configuration](https://huggingface.co/mlx-community/granite-3b-code-base-8bit/blob/6e2b4e99b1edf432f45f6d4e389941b161be7d93/config.json) specifies 2,048 positions. Five of the 512 prompts left fewer than 128 tokens free. On gap 390, oMLX processed 2,017 input tokens and generated 43, exceeding that window. We kept the case in the comparison so all models faced the same gaps.

Each server also handled the [VS Code replay](#vs-code-provider-replay) in a separate profile with VS Code 1.148.0, Go extension 0.58.0 and `gopls`. The 48 typing sequences reuse editor cases. Each started with a cleared suggestion cache, then issued four calls 80 ms apart, adding one character between calls. We timed only the last call, which could reuse work. The original editor workspace and offline Go module cache are external to this repository. Granite returned HTTP 400 for editor IDs 46, 60 and 79 because the prompts exceeded its context window. A separate `compact` retry kept those scores unchanged and produced one formatted match (ID 60).

### Read the measurements

- [Per-request records](heldout/models.tsv) use the same case IDs as [current file](heldout.json), [editor](go-editor.json) and [rapid typing](go-typing.json). Times include empty results. Percentiles use nearest rank. Only current-file rows have per-request timeout data.
- Each nonempty insertion was checked against the original file literally and after `gofmt`. Missing suggestions count as misses. For eligible editor cases, `build` records whether the edited package compiled offline. We reused the reference build for identical files. No generated program was run.
- [Checkpoint and memory records](heldout/models.json) give total weight bytes and peak server memory sampled every 250 ms from startup through the editor replay, including warm-up and cancellation checks. MLX uses macOS physical footprint. llama.cpp uses resident set size, including mapped weights. The metrics differ and exclude VS Code.

## OpenInline 0.1.1 test setup

- M5 Ultra Mac Studio, 256 GB memory, macOS, Node.js 22.16.0 and Go 1.27.5.
- Stock oMLX 0.8.5 on loopback with one generation slot, server cache disabled and no speculative decoding. The model was warm before scoring.
- Official [Qwen2.5-Coder 3B Base BF16](https://huggingface.co/Qwen/Qwen2.5-Coder-3B/tree/09d9bc5d376b0cfa0100a0694ea7de7232525803). All 11 local files matched the upstream snapshot, including both weight shards. No fine-tune or adapter was loaded.
- OpenInline used the Qwen template, responsive context, automatic stopping, a 128-token limit, temperature 0.1 and a 1,500 ms generation timeout. Each gap was scored once. Sampling, hardware and server load can change results.

## Current-file completions

We removed code at 512 positions in 348 files from 119 repositories and asked OpenInline to fill each gap. The [512 results](heldout.json) include timings, stop reasons and scores, without source code or suggestions. The model returned text for every gap. First text arrived in a median of 96.5 ms. The complete suggestion took at most 250 ms in 320 cases and at most 500 ms in 432 cases.

| Missing code | Cases | Exact | After `gofmt` | Parsed | Median | p95 |
|---|---:|---:|---:|---:|---:|---:|
| Rest of an identifier and line | 93 | 53 | 53 | 80 | 209.0 ms | 1081.9 ms |
| Rest of a partially typed line | 85 | 42 | 45 | 72 | 194.2 ms | 1054.1 ms |
| Line after indentation | 118 | 57 | 58 | 105 | 224.3 ms | 1091.7 ms |
| Whole line including indentation | 123 | 56 | 57 | 109 | 215.5 ms | 1086.3 ms |
| Multiline block | 93 | 25 | 25 | 80 | 327.5 ms | 1110.8 ms |
| **All gaps** | **512** | **233** | **238** | **446** | **218.5 ms** | **1091.6 ms** |

Exact matches preserve whitespace. The formatted comparison runs `gofmt` on each complete file and checks equality with the formatted original. Parsed means `gofmt` accepted the file. Parsing does not establish that the package builds or behaves correctly.

The slowest 43 requests took at least one second. None matched the formatted reference. Multiline blocks were the hardest category, with 25 matches in 93 cases. These are observations from this run. The suite does not measure what developers would accept.

### Reproduce the 512 cases

The [gap list](heldout/gaps.tsv) records the source pair ID, character offset, length and kind for each case. It comes from an earlier Go completion study. That study partitioned [Go Fix SFT](https://huggingface.co/datasets/sumpterc/go-fix-sft/tree/2437eac046ed6318d9b42d332b54ca516bdb5959) by repository, using 421 gaps from the upstream train partition and 91 from its test partition. None of the 119 repositories appears in the study’s editor training or validation sets. We cannot rule out prior exposure during Qwen training.

Use Python 3.11 or later with Polars, the Hugging Face CLI, Node.js 22 or 24 and Go. For the original 0.1.1 results, run [oMLX](https://docs.openinline.dev/providers/omlx/) with the research-licensed 3B BF16 checkpoint, `--no-cache` and `--max-concurrent-requests 1`. For the [server comparison](#stock-servers-and-prompt-caching), use the corresponding flags below. Replace `MODEL_ID` with the ID from your server. Run these commands from the repository root in a POSIX shell. Use a directory outside the project for the downloaded files.

```sh
npm ci --ignore-scripts
npm run build
DATA="$HOME/.cache/openinline/go-fix-sft"
hf download sumpterc/go-fix-sft --repo-type dataset \
  --revision 2437eac046ed6318d9b42d332b54ca516bdb5959 \
  'examples/split=train/data_0.parquet' 'examples/split=test/data_0.parquet' \
  --local-dir "$DATA"
python3 -m venv "$DATA/venv"
"$DATA/venv/bin/python" -m pip install polars==2.2.0
"$DATA/venv/bin/python" benchmarks/heldout/reconstruct.py "$DATA" | \
  node benchmarks/heldout/run.cjs http://127.0.0.1:8000/v1 MODEL_ID > result.json
node -p 'require("./result.json").summary'
```

The [extractor](heldout/reconstruct.py) verifies both Parquet checksums and the original file hashes. The [runner](heldout/run.cjs) sends only the benchmark prompts to a loopback endpoint. Set `OPENINLINE_BENCH_KEY` if needed. It uses the extension’s prompt construction, streaming and stopping code. Timing starts after prompt construction and ends when the server finishes or OpenInline stops the stream. It excludes initial model loading, editor scheduling, definition lookup and grading. Percentiles use nearest rank. The default run checks formatting with `gofmt`. The optional behavioral grader compiles candidate code and runs eligible tests in WebAssembly.

## VS Code provider replay

The [editor run](go-editor.json) covered 158 gaps from 34 public Go repositories in VS Code 1.148.0 with the Go extension 0.58.0 and gopls. We exposed the packaged provider to a temporary benchmark command in an isolated profile. Each file was replayed in a scratch workspace, with a 20 ms definition budget. The original repositories were used separately for build checks. This measures the provider from invocation to response, including eligibility checks and context lookup. It excludes editor scheduling and rendering.

| Scenario | Offers | Exact | After `gofmt` | Parsed | Built | Median | p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Single request | 158/158 | 100 | 103 | 142 | 58/69 | 207.5 ms | 1085.7 ms |
| [Rapid typing](go-typing.json) | 48/48 | 34 | 34 | 42 | 16/21 | 175.9 ms | 1103.9 ms |

For builds, the reference package had to compile offline and include the target file. The 69 eligible gaps came from 22 package directories. We checked each insertion in isolation, with dependencies fixed and cgo disabled. A build does not prove functional correctness.

- **Rapid typing.** We issued four provider calls 80 ms apart, typing one more reference character on each step and cancelling the previous call. The table scores and times only the final call. Across the 48 sequences, 124 earlier calls were still pending when cancelled. No cancelled call returned a late suggestion.
- **Cancellation and reuse.** All 18 deliberate cancellations at 35 ms returned without a late suggestion. In 24 separate checks, typing the first character of a completed suggestion returned the expected remainder in all 24 cases, with a 0.4 ms median.
- **Behavior checks.** All five basic fixtures and 36 cross-file fixtures passed their Go tests. Of the cross-file completions, 22 matched the reference exactly and 14 used an equivalent accessor method. These small generated fixtures are separate from the 158 public-code gaps.

The original editor replay workspace and offline module cache are external to the repository. The records above support auditing the results. The synthetic [editor typing benchmark](#editor-typing-benchmark) below exercises cancellation and reuse without that workspace.

## Public MLX checkpoints

We replayed the same gaps with the published MLX Community [8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-3B-8bit/tree/131c6c203ff7de21c9307668d102dd6f539dd4f0) and [4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-3B-4bit/tree/529a507eac8bcf5117c34fd5a4e31922ccab9e47) conversions of Qwen2.5-Coder 3B Base. Both use groups of 64 weights. We verified the downloaded files against the pinned revisions and loaded each checkpoint unchanged in its own oMLX process. The BF16 rows repeat the baseline above.

### Current file

| Model | Offers | Peak server memory | Median first text | Median | p95 | Matched after `gofmt` | Parsed |
|---|---:|---:|---:|---:|---:|---:|---:|
| BF16 | 512/512 | 7.80 GB | 96.5 ms | 218.5 ms | 1091.6 ms | 238/512 | 446/512 |
| Q8 | 512/512 | 4.81 GB | 89.2 ms | 188.8 ms | 760.1 ms | 243/512 | 447/512 |
| Q4 | 467/512 | 3.39 GB | 84.5 ms | 171.1 ms | 638.4 ms | 77/512 | 199/512 |

Q8 reduced median latency by 14% and p95 by 30% relative to BF16. It returned a formatted match within 250 ms on 235 gaps, compared with 209 for BF16 and 77 for Q4. On the 232 gaps both Q8 and BF16 matched, median latency fell from 193.1 to 165.0 ms. Q8 gained 11 matches and lost six. One pass provides little evidence of an accuracy improvement.

### VS Code with gopls

| Model | Workload | Offers | Median | p95 | Matched after `gofmt` | Built |
|---|---|---:|---:|---:|---:|---:|
| BF16 | VS Code | 158/158 | 207.5 ms | 1085.7 ms | 103/158 | 58/69 |
| Q8 | VS Code | 158/158 | 183.4 ms | 767.9 ms | 105/158 | 60/69 |
| Q4 | VS Code | 141/158 | 164.9 ms | 659.2 ms | 29/158 | 13/69 |
| BF16 | Rapid typing | 48/48 | 175.9 ms | 1103.9 ms | 34/48 | 16/21 |
| Q8 | Rapid typing | 48/48 | 130.8 ms | 672.2 ms | 35/48 | 16/21 |
| Q4 | Rapid typing | 48/48 | 156.0 ms | 629.0 ms | 16/48 | 9/21 |

Q8 delivered 97 formatted matches within 250 ms in VS Code, up from 81 with BF16. Both passed all 41 basic and cross-file fixtures. Q4 passed 17. Its lower median included 17 empty responses in VS Code, and only 13 of 69 eligible requests produced a suggestion that built. For this Go workload, we recommend Q8 over Q4.

### Reproduce the comparison

Download either checkpoint into its own oMLX model directory. Use the ID listed by your server in the [512-case runner](#reproduce-the-512-cases).

```sh
hf download mlx-community/Qwen2.5-Coder-3B-8bit --revision 131c6c203ff7de21c9307668d102dd6f539dd4f0 --local-dir "$HOME/Models/Qwen2.5-Coder-3B-8bit"
hf download mlx-community/Qwen2.5-Coder-3B-4bit --revision 529a507eac8bcf5117c34fd5a4e31922ccab9e47 --local-dir "$HOME/Models/Qwen2.5-Coder-3B-4bit"
```

The [Q8](mlx-q8.json) and [Q4](mlx-q4.json) records use the same case IDs as BF16. Each timing includes requests with no suggestion. Missing suggestions count as misses and cannot pass a build. These results compare complete downloads. The tokenizers differ in their end-of-text settings, so the comparison cannot isolate the effect of bit width.

Weight files total 6.17 GB for BF16, 3.28 GB for Q8 and 1.74 GB for Q4. We [sampled the oMLX process](mlx-memory.json) every 250 ms from startup through warm-up and the first 64 current-file requests in a separate run per model. Peak memory is the highest macOS physical footprint observed, in decimal GB. It excludes VS Code and other processes. Allow additional RAM for the rest of the system and longer contexts.

## Stock servers and prompt caching

We ran OpenInline 0.2.0 with the public [MLX 8-bit](#public-mlx-checkpoints) and [GGUF Q8_0](#llamacpp-memory-and-n-gram-drafting) versions of Qwen2.5-Coder 3B Base. Each configuration started with a fresh server, one warm-up and the same 512 current-file requests in order. We used automatic stopping, responsive context, temperature 0.1, a 128-token cap and a 1,500 ms generation timeout. Timing starts after prompt construction. The run excludes editor rendering, Go definition lookup and OpenInline’s suggestion cache.

[See the results](https://docs.openinline.dev/performance/results/#server-comparison). The [per-gap records](heldout/servers.tsv) use the zero-based row of the gap list. `matched` compares the entire file after `gofmt`. Missing offers count as misses. Timings include all requests, with a blank first-text time if the server returned no text. We used nearest-rank percentiles. These are comparisons of complete server setups, including different model conversions and samplers.

### Server settings

Use oMLX 0.8.5 on Apple silicon with a dedicated, empty base path for each trial. Replace `RUN` with the run ID and `LIMIT` with the request limit from the table. oMLX can save command-line options in the base path. Add the cache flags from the table to this command.

```sh
omlx serve --base-path "$HOME/.openinline-RUN" --model-dir "$HOME/Models" \
  --host 127.0.0.1 --port 8000 --headless --no-hf-cache \
  --memory-guard balanced --max-concurrent-requests LIMIT
```

| Run ID | Limit | Additional flags |
| --- | ---: | --- |
| `off1` | 1 | `--no-cache` |
| `off8` | 8 | `--no-cache` |
| `ssd1` | 1 | `--paged-ssd-cache-max-size 2GB --hot-cache-max-size 0` |
| `ssd8` | 8 | `--paged-ssd-cache-max-size 2GB --hot-cache-max-size 0` |
| `hot1` | 1 | `--paged-ssd-cache-max-size 2GB --hot-cache-max-size 1GB` |

Each SSD run used an empty cache directory under its own base path. The replay used the same MLX and GGUF revisions linked above. The limit sets how many requests the server can handle at once. We sent one request at a time, so this test cannot predict multi-user throughput. For `cpp`, use the [llama.cpp command below](#llamacpp-memory-and-n-gram-drafting) with 3 / 4 n-gram drafting and `--cache-ram 0`. The head-to-head comparison used a fresh run, separate from the earlier four-way llama.cpp cache test.

We [sampled memory](heldout/server-memory.json) every 250 ms from server startup through the follow-ups. oMLX uses macOS physical footprint. llama.cpp uses resident set size, which includes mapped model pages. Compare memory only within the same metric.

### Revisit the same prompts

Add `--follow-ups` after the model ID in the [512-case command](#reproduce-the-512-cases). The runner issues 144 more requests before grading. It reports the [follow-up timings](heldout/revisits.tsv) separately. Each sequence starts at the original gap and adds the first three reference characters one at a time. We wait for each response to finish.

1. Visit 12 long files in turn, completing all three edits in one file before moving to the next.
2. Cycle through the first four files at each edit position. Repeat that pass three times.
3. Cycle through all 12 files at each edit position once.

For each group we report the 36 requests after an edit, excluding the 12 initial positions. The first group changes the prompt on every edit. The next two revisit prompts from the first group. These are repeated requests, not additional independent quality samples or a simulation of how often developers return to exactly the same code.

## Go stopping modes

Keep `openInline.multiline` on `auto` for multi-statement suggestions. Try `adaptive` if you often finish a Go expression and the model adds an unwanted second statement. It can stop at the first complete line. Open blocks, unfinished expressions and blank lines still use automatic stopping.

We compared both modes in OpenInline 0.2.0 with the same 512 gaps, then tested 384 different gaps from Go standard-library test files. Each row shows **auto → adaptive**. The GGUF runs used llama.cpp with the public Q8_0 model and no speculative decoding. The MLX run used oMLX with the public 8-bit model.

| Suite | Gaps | Formatted matches | Parsed | Median |
|---|---:|---:|---:|---:|
| GGUF | 512 | 247 → 260 | 456 → 470 | 232.0 → 226.5 ms |
| MLX | 512 | 246 → 252 | 449 → 458 | 188.0 → 187.1 ms |
| Stress test (GGUF) | 384 | 137 → 131 | 325 → 342 | 290.6 → 250.4 ms |

The stress test used 96 gaps of each kind. Adaptive stopping gained six matches within single statements but lost 12 when the gap started mid-statement and included a second statement. Matches were unchanged for multiline constructs and pairs of statements starting on a blank line. A shorter answer can parse and still omit requested code.

These [per-gap scores](heldout/stopping.tsv) come from separate live runs. Sampling can change the output, and we used the 512 gaps during development. To try both modes, run the [512-case benchmark](#reproduce-the-512-cases) twice, adding `--adaptive` after the model ID on the second run.

## llama.cpp memory and n-gram drafting

For a single autocomplete client on a memory-constrained machine, try `--cache-ram 0` first. It disables the server’s extra RAM cache for past prompts. The active context and OpenInline’s suggestion cache still work. Repeatedly switching between long prompts may benefit from a larger server cache.

We ran the [same 512 gaps](#reproduce-the-512-cases) with OpenInline 0.2.0, the public [Qwen2.5-Coder 3B Q8_0 GGUF](https://huggingface.co/ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF/tree/3b5e565e0306b2329d8a85ce2fc3767ffc694364) and llama.cpp build 12977 on Metal. Each row used a fresh server, a warm-up request, one slot and automatic stopping. All four runs returned **identical suggestions** on all 512 gaps. Of those, 247 matched after formatting and 456 parsed.

| N-gram lookup / draft | Cache limit (MiB) | Peak resident memory | First text (median) | Median | p95 | Matches within 250 ms |
|---|---:|---:|---:|---:|---:|---:|
| Off | 0 | 3.78 GB | 140.8 ms | 231.5 ms | 838.0 ms | 191 |
| 3 / 4 | 0 | 3.79 GB | 140.8 ms | 225.0 ms | 569.7 ms | 210 |
| 3 / 4 | 256 | 4.59 GB | 142.5 ms | 225.8 ms | 569.2 ms | 206 |
| 3 / 4 | 8192 | 14.92 GB | 144.8 ms | 226.2 ms | 550.6 ms | 205 |

With these settings, llama.cpp looks for an earlier occurrence of the last three tokens. It proposes up to four tokens that followed that occurrence and lets the model verify them. It needs no second model or extension setting. With the extra cache off, the biggest gain was on long responses. Among the 247 matching answers, p95 fell from 299 to 280 ms.

Identical results on isolated prompts do not guarantee identical suggestions while typing. We also replayed 48 positions six times each in VS Code, typing three characters per position. With the default server cache, regular decoding and n-gram drafting each matched 212 of 288 final answers. On the four passes at 80 ms between characters, p95 after the last edit fell from 759 to 557 ms. Timing affected which requests reused earlier text.

[Per-gap measurements](heldout/llama.tsv) use the zero-based order of the gap list. We [sampled resident memory](heldout/llama-memory.json) every 250 ms through the 512 requests and 144 follow-up requests across one, four or twelve files. Resident memory includes mapped model pages and differs from the macOS physical footprint reported for oMLX. The 8,192 MiB default in this build filled up during a long run with unrelated prompts. Short sessions may use much less. All tests used the same 256 GB Mac Studio.

The cache helped when revisiting identical prompts. On 36 follow-up requests cycling through four previously used files, median time to first text was 10 ms with the default cache and 198 ms with it off. On 36 consecutive edits with new prompts, both took about 197 ms. These follow-ups deliberately bypassed the extension’s own suggestion cache.

To reproduce the low-memory n-gram run, use the [llama.cpp setup](https://docs.openinline.dev/providers/llama-cpp/) with these options. Run the [512-case benchmark](#reproduce-the-512-cases) against `http://127.0.0.1:8080/v1` with model ID `original`.

```sh
llama-server -m qwen2.5-coder-3b-q8_0.gguf --alias original \
  --host 127.0.0.1 --port 8080 -c 8192 -np 1 --seed 4107 --cache-ram 0 \
  --spec-type ngram-simple --spec-ngram-simple-size-n 3 --spec-ngram-simple-size-m 4
```

Omit the final line and the preceding backslash for regular decoding. Check `llama-server --help` for flag names in your build.

## Short server comparison

The [12-example runner](run.cjs) is a quick compatibility check for different server configurations. Its short prompts are much easier than the source-file gaps above. Use the larger suites to estimate typical completion times.

For TypeScript, Node.js, Python and Java, see the [additional completion samples](languages/README.md).

### Run the short comparison

Install Node.js 22 or 24 and Go with `gofmt` on your PATH. Start a [local server](https://docs.openinline.dev/providers/) that supports `GET /models` and `POST /completions`. Run the following from the repository root, substituting your API base, model ID and number of passes (1–100).

```sh
npm ci --ignore-scripts
npm run build
npm run --silent benchmark -- http://127.0.0.1:8080/v1 coder 3 > result.json
node -p 'require("./result.json").summary'
```

If the server requires a key, set `OPENINLINE_BENCH_KEY` in your environment. Check the model ID in the results before sharing them. For editor rendering and Tab acceptance, use the [editor tests](../CONTRIBUTING.md#editor-tests).

### Reading the short comparison

The runner makes one unscored warm-up request, then repeats the examples in order. It uses Qwen markers, responsive context, 128 new tokens, temperature 0.1 and a 30-second timeout. It skips cross-file lookup and suggestion reuse. Server caching and sampling can affect repeat runs.

- `exact` counts insertions identical to the reference, including whitespace. `matches` compares the completed files after `gofmt`. `formatted` counts files that `gofmt` could parse. None of these measures whether the program behaves correctly.
- `first` measures time to the first nonempty text chunk. `ms` measures time to the end of the stream or a local stopping point. Both exclude editor scheduling, rendering and formatting.
- `p50` and `p95` use nearest-rank percentiles for successful requests. `over1500` counts requests that took longer than 1,500 ms, the editor default during these runs. Check `errors` before comparing timings.

### Short comparison results

December 9, 2026 · M5 Ultra Mac Studio · 256 GB · One request at a time · No MTP head

Each row covers three passes over the same 12 examples. All 36 requests per configuration returned suggestions within 1500 ms. Click a configuration for individual samples.

| Server and checkpoint | Exact / 36 | After gofmt / 36 | First text p50 ms | Total p50 / p95 ms |
|---|---:|---:|---:|---:|
| [llama.cpp Q8_0](llama.json) | 36 | 36 | 7.6 | 19.9 / 27.7 |
| [Stock oMLX BF16](original.json) | 33 | 36 | 28.8 | 45.4 / 53.4 |
| [Stock oMLX public MLX Q4](omlx.json) | 3 | 6 | 18.9 | 85.0 / 163.1 |
| [Stock oMLX locally converted Q4](control.json) | 5 | 8 | 19.1 | 58.7 / 125.7 |
| [MLX-LM public MLX Q4](mlx-lm.json) | 3 | 6 | 27.6 | 72.3 / 612.0 |
| [Ollama Q8_0 import](ollama.json) | 0 | 0 | 8.4 | 123.9 / 238.3 |
| [Ollama Q8_0 plain template](ollama-raw.json) | 0 | 0 | 8.5 | 107.4 / 180.4 |

### Tested configurations

- **llama.cpp** build 12359 (`b1b770d90`) used [Qwen2.5-Coder 3B Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF/tree/3b5e565e0306b2329d8a85ce2fc3767ffc694364), one slot and an 8192-token context. The GGUF SHA-256 was `a522a906e299ed34db738b9626b2cd0da9e446c14674468a22fc2eae3dbd344d`.
- **oMLX** 0.8.5 (`f7a8136`) used the [BF16 base](https://huggingface.co/Qwen/Qwen2.5-Coder-3B/tree/09d9bc5d376b0cfa0100a0694ea7de7232525803), a [public MLX 4-bit conversion](https://huggingface.co/mlx-community/Qwen2.5-Coder-3B-4bit/tree/529a507eac8bcf5117c34fd5a4e31922ccab9e47) and a local 4-bit conversion with group size 64. BF16 missed the same comparison expression on each pass before formatting. Both 4-bit builds often returned extra text.
- **MLX-LM** 0.32.3.dev8+g0d4d3d04f served the public MLX 4-bit model with `python -m mlx_lm.server --model /path/to/model --host 127.0.0.1 --port 18634`. The server accepted `default_model` even though it listed the model path.
- **Ollama** 0.40.18 used the llama.cpp GGUF. The first Modelfile contained `FROM /path/to/model.gguf`. The second used `FROM coder`, `TEMPLATE """{{ .Prompt }}"""` and `PARAMETER repeat_penalty 1` on separate lines. Both configurations often returned a whole function instead of the missing expression.

## Editor typing benchmark

Run `OPENINLINE_EDITOR_BENCH=1 npm run test:editor` from a POSIX shell to add a typing replay to the [packaged editor tests](../CONTRIBUTING.md#editor-tests). On PowerShell, set `$env:OPENINLINE_EDITOR_BENCH = "1"` before running `npm run test:editor`.

The replay opens a temporary Go file with 35,000 comment lines. A loopback fixture streams the rest of `value` after you type `v` and holds the stream open for 300 ms. The test types `a`, accepts the suggestion and checks the resulting code at four debounce settings and typing intervals. It reports request count, time from the second keystroke to the next provider offer (polled every 8 ms), and the interval between the first and last request. A single request has a zero interval. This interval does not measure time to visible text. Scheduler timing varies across editor versions and machines.
