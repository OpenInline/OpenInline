# Markdown stopping and small models

For an opt-in Markdown mode, start with a 24-token limit and stop at the first sentence, line or relevant Markdown delimiter. Qwen2.5-Coder 1.5B is a practical choice if it already powers your code suggestions. Granite 4.1 3B Base is also worth testing for prose. These measurements cover the prototypes. The dedicated Markdown mode uses a refinement of the narrow filter that also allows a known port on an existing host.

## VS Code

We tested [90 existing examples](README.md) and [30 fresh examples](holdout.json) in English. Each run covered 40 documentation files, 40 notes and 40 reports. The middle column counts usable suggestions on 84 gaps with a suffix. The other 36 cases ask for a continuation at the end of a file. Fresh cases overlap both groups and were written before the new runs. We developed the narrow filter after seeing these results.

| Configuration | Exact | Usable | Rejected | Empty | Middle / 84 | Fresh / 30 | Median ms | p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen auto 128 | 34 | 55 | 65 | 0 | 44 | 12 | 121.2 | 399.8 |
| Qwen Markdown 24 | 53 | 83 | 37 | 0 | 58 | 21 | 87.2 | 91.2 |
| Qwen strict 24 | 47 | 75 | 31 | 14 | 53 | 20 | 87.0 | 90.7 |
| Qwen narrow 24 | 51 | 81 | 33 | 6 | 56 | 20 | 87.1 | 92.1 |
| Granite auto 128 | 41 | 57 | 60 | 3 | 46 | 15 | 69.4 | 808.3 |
| Granite Markdown 24 | 63 | 87 | 28 | 5 | 59 | 21 | 57.5 | 109.6 |
| Granite narrow 24 | 61 | 85 | 25 | 10 | 57 | 20 | 57.7 | 108.9 |

Exact is a subset of usable. An alternate must fit the surrounding Markdown, make sense in context and avoid unsupported facts. Rejected suggestions need edits or are misleading. Empty includes withheld suggestions. Each row counts all 120 requests. One AI reviewer assessed distinct insertions in context, with the same grade for identical text on the same case. These judgments are subjective. They do not measure user acceptance.

### Implementation check

With the dedicated Markdown setting enabled and Additional Languages off, the Qwen 1.5B oMLX replay produced 54 exact matches and 30 usable alternatives. Of the remaining 36 cases, 32 needed edits and four returned no suggestion. This includes 59 usable completions in the middle of a file and 21 on the 30 fresh examples. Median latency was 87.0 ms and p95 was 90.7 ms.

Compared with the narrow prototype, the implementation restored the port numbers in `d14` and `h04` and the space after a quote marker in `d06`. The recorded run is `editor-markdown24`. It used the same greedy decoding and test hooks as the prototypes.

### What changed

- **Boundaries.** Qwen completed the table row in `r07` without inventing another week of uptime data. On the 30 fresh cases it went from 12 usable insertions to 21. The 24-token limit alone made little difference to quality.
- **Strict filtering.** With Qwen, requiring numbers and link targets to appear in the document and filtering mentions, repeated text and data rows hid eight usable answers along with six bad ones. Correct calculations such as space saved in `r15` often require a new number.
- **Narrow filtering.** Checking for new URLs, mentions and CSV/TSV rows blocked the fake API URL in `h05` and the invented owner in `h15`. It also suppressed valid port completions in `d14` and `h04`. A number already present in a document can still be wrong, as shown by the earlier appointment time in `n10`. Treat factual suggestions as drafts.

## Controlled server runs

| Configuration | Exact | Usable | Rejected | Empty | Middle / 84 | Fresh / 30 | Median ms | p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen MLX auto128 | 34 | 55 | 65 | 0 | 44 | 12 | 121.6 | 397.5 |
| Qwen MLX auto24 | 34 | 54 | 66 | 0 | 43 | 12 | 85.3 | 88.3 |
| Qwen MLX line24 | 44 | 65 | 55 | 0 | 43 | 17 | 85.3 | 88.2 |
| Qwen MLX stop24 | 53 | 83 | 37 | 0 | 58 | 21 | 85.3 | 88.2 |
| Qwen MLX stop12 | 53 | 81 | 39 | 0 | 56 | 21 | 49.9 | 52.4 |
| Qwen MLX md24 | 47 | 75 | 31 | 14 | 53 | 20 | 85.4 | 88.5 |
| Qwen MLX md12 | 47 | 74 | 32 | 14 | 52 | 20 | 49.9 | 52.8 |
| Qwen GGUF auto128 | 34 | 57 | 63 | 0 | 45 | 14 | 49.6 | 487.2 |
| Qwen GGUF stop24 | 53 | 84 | 36 | 0 | 58 | 22 | 40.7 | 82.3 |
| Qwen GGUF md24 | 47 | 76 | 29 | 15 | 53 | 21 | 39.3 | 76.7 |
| Qwen GGUF md12 | 47 | 75 | 30 | 15 | 52 | 21 | 39.3 | 67.3 |
| Granite GGUF auto128 | 41 | 57 | 60 | 3 | 46 | 15 | 66.5 | 804.3 |
| Granite GGUF stop24 | 63 | 87 | 28 | 5 | 59 | 21 | 55.0 | 103.4 |
| Granite GGUF md24 | 56 | 77 | 21 | 22 | 52 | 19 | 54.7 | 103.0 |
| Granite GGUF md12 | 56 | 77 | 21 | 22 | 52 | 19 | 54.8 | 102.6 |

On the same llama.cpp server with Markdown stopping at 24 tokens, Granite produced 87 usable insertions and Qwen produced 84. Granite alone passed 13 cases and Qwen alone passed 10. Granite did better on short prose (27 vs. 22 of 30) and Qwen on structure (29 vs. 26 of 33). The small overall difference is inconclusive.

## Models and memory

All three conversions declare Apache 2.0. The [Qwen license](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B/blob/main/LICENSE) and [IBM model card](https://huggingface.co/ibm-granite/granite-4.1-3b-base) cover the upstream models. [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) permits commercial use subject to its terms.

| Public checkpoint | Peak server memory | Metric |
| --- | ---: | --- |
| [Qwen 1.5B MLX 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit/tree/3f5e9928d58e9fc4071265862aa220cfd4258ab8) | 2.46 GB | macOS physical footprint |
| [Qwen 1.5B GGUF Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-1.5B-Q8_0-GGUF/tree/8be1b8a895a84beea772817caaa71eba6b6e0d07) | 2.05 GB | Resident set size |
| [Granite 4.1 3B Base GGUF Q8_0](https://huggingface.co/Beinsezii/granite-4.1-3b-base-Q8_0-GGUF/tree/0f873d84fb8910bb873be010647f59cd1686c1f4) | 4.45 GB | Resident set size |

We sampled the server process every 100 ms from startup through testing, one model at a time, on an M5 Ultra Mac Studio with 256 GB. Figures use decimal GB and exclude the OS, VS Code and other processes. The two metrics account for mapped weights differently. Short prompts and a single slot limit memory demand. These results do not establish total RAM requirements for smaller Macs.

## Method and replay

We used OpenInline 0.2.0, VS Code 1.148.0, oMLX 0.8.5 with its paged cache disabled or llama.cpp with Metal, 8,192 tokens, one slot, seed 4107 and `--cache-ram 0`. Both servers ran warm with ordinary decoding. All requests used the Qwen marker order, responsive context, a 1,500 ms timeout and greedy decoding. Round one used temperature 0.1, so compare against the fresh controls here.

The editor test used temporary extension copies with test hooks and an empty suggestion cache for each request. The prototypes replaced the streaming postprocessor in those copies. We called the provider directly, applied each nonempty insertion and checked that removing it restored the original document. Timings exclude rendering and editing. This replay did not exercise partial acceptance, rapid typing or Undo. Headless requests used file order and omitted VS Code overhead. Each configuration ran once per case. Percentiles use nearest rank.

[Per-case grades and timings](round2.tsv) use `editor` for Qwen on oMLX and `editorIBM` for Granite on llama.cpp. Headless runs use `mlx`, `cpp` and `ibm` in the order of the model table. The digest is the first eight hexadecimal characters of SHA-256 over the case ID, one null byte and the UTF-8 insertion. It lets you check repeated outputs without publishing generated text.

After building the extension, run the examples below with your local server and model ID. Set `OPENINLINE_BENCH_KEY` if required.

```sh
node benchmarks/markdown/check.cjs
node benchmarks/markdown/compare.cjs http://127.0.0.1:8000/v1 MODEL_ID auto128 auto24 line24 stop24 stop12 md24 md12 narrow24 markdown24
```

The number sets the token limit. `auto` and `line` use generic automatic and single-line stopping. `stop` adds Markdown boundaries, `md` adds strict filtering and `narrow` uses the narrower filter instead. Use `markdown24` for the dedicated extension rules. The runner prints JSON lines. Review each insertion with both sides of its gap.
