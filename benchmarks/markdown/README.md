# Markdown completion benchmarks

- [Markdown FIM 1.5B v0.1.0-rc1](fim-1.5b.md) covers 108 new writing prompts and a separate VS Code benchmark on 90 public gaps.
- [Markdown FIM 7B v0.1.0-rc1](fim-7b.md) compares the writing adapter and fused MLX builds with the unadapted 7B model.
- [Qwen 1.5B vs. 7B](qwen7.md) compares speed, memory and suggestion quality in Markdown mode.
- [Switching between Go and Markdown](switching.md) covers first use, warm-up and repeated tab changes.
- [Token limits and sentence stopping](stopping.md) tests longer suggestions, abbreviations and repetition.
- [Round two](round2.md) compares small models, stopping rules and filters on 120 examples.

The original pilot below used the generic language rules in OpenInline 0.2.0. All documents are fictional and written in English.

## Test set

- [72 short cases](cases.json) cover formatting, facts and prose. Each category includes eight documentation examples, eight notes and eight reports.
- [18 longer passages](passages.json) test the same three kinds of documents in context. We added these after reviewing the first run to check whether the findings extended to paragraphs. Neither set is a blind holdout.
- Each `source` contains one `<gap>`. Only the surrounding text goes to the model. The `answer` is one possible insertion. Of 90 cases, 66 have a suffix and 24 test continuation at the end of a file. Score them separately when evaluating FIM.

## Editor results

| Task | Cases | Auto exact | Auto usable | Single-line exact | Single-line usable |
| --- | ---: | ---: | ---: | ---: | ---: |
| Markdown structure | 24 | 13 | 14 | 17 | 18 |
| Facts and calculations | 24 | 10 | 12 | 10 | 13 |
| Short prose | 24 | 3 | 15 | 4 | 11 |
| Longer passages | 18 | 0 | 3 | 2 | 5 |
| **Total** | **90** | **26** | **44** | **33** | **47** |

Single-line stopping helped at the end of a file (15 usable vs. 9). For the 66 gaps with text on both sides, auto produced 35 usable suggestions and single-line produced 32. The two modes agreed on 40 usable and 39 rejected cases. The remaining 11 changed in both directions. Sampling varies across requests, so these small differences do not establish a winner.

Median provider latency was 121 ms in both modes. The 95th percentile was 433 ms for auto and 428 ms for single-line. All 180 requests returned text. The editor test inserted each suggestion at its reported range, checked the surrounding text and removed the insertion programmatically. It did not test ghost-text rendering, Tab or Undo.

**What went wrong?** Auto sometimes continued past a good answer. In `r07` it closed the table row, then invented more weeks of uptime data. Single-line stopped at the closing pipe. Both modes used the superseded appointment time in `n10` and contradicted the group sizes in `r14`. A line limit alone cannot protect factual accuracy.

## Scoring and setup

[Per-case results](results.tsv) include the mode, grade, elapsed milliseconds, whether the insertion began with the full reference and continued (`extra`), whether it contained a newline and its length. An exact match includes whitespace. An alternate is a subjective review of the whole insertion in context. Count it if it reads naturally, fits the surrounding Markdown and stays consistent with the supplied information. Reject broken syntax, ungrounded claims, contradictions, repetitions and suggestions that need trimming. Usable means exact or alternate. These are single-reviewer model judgments, not measured user acceptance.

We used OpenInline 0.2.0 in VS Code 1.148.0 on an M5 Ultra Mac Studio with 256 GB of memory, oMLX 0.8.5 and [Qwen2.5-Coder 1.5B Base 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit/tree/3f5e9928d58e9fc4071265862aa220cfd4258ab8). One warm server slot, no extra prompt cache, ordinary decoding, Qwen template, responsive context, 128 tokens, temperature 0.1 and a 1,500 ms generation timeout.

A test hook in a temporary copy of the packaged extension invoked the provider directly on a Markdown document and reset suggestions between cases. Each set ran once per mode in separate VS Code profiles, in the same shuffled order within each pair. The timer covered the provider call, excluding document setup and rendering. Percentiles use nearest rank.

## Replay without VS Code

From the repository root, build the extension and substitute your loopback URL and model ID. Set `OPENINLINE_BENCH_KEY` if needed.

```sh
npm ci --ignore-scripts
npm run build
node benchmarks/markdown/run.cjs http://127.0.0.1:8000/v1 MODEL_ID auto
node benchmarks/markdown/run.cjs http://127.0.0.1:8000/v1 MODEL_ID singleLine
```

The runner prints one JSON record per case. It uses the extension’s prompt and generation code in file order, excludes editor overhead and checks exact matches only. A separate replay returned 30/90 exact matches with auto and 34/90 with single-line. Review the surrounding text before scoring alternate wording.

For the current editor behavior, enable [Markdown in User Settings](https://docs.openinline.dev/configuration/languages/#markdown). The pilot runner above deliberately keeps the original generic rules.
