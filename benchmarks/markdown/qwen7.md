# Qwen2.5-Coder 7B for Markdown

For notes and reports, 7B at 4-bit is worth trying if you can spare about 3 GB more server memory. It produced seven more usable suggestions than 1.5B across 120 cases and added 44 ms to median latency. For documentation alone, the difference was one suggestion. Keep 1.5B if responsiveness matters most.

| MLX Community base model | Exact | Usable | Rejected | Empty | Median | p95 | Peak server memory |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [1.5B 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit/tree/3f5e9928d58e9fc4071265862aa220cfd4258ab8) | 54 | 84 | 32 | 4 | 87.0 ms | 90.7 ms | 2.43 GB |
| [7B 4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-4bit/tree/cab20e400ce53ba487d9403ad7fddc3db793277b) | 58 | 91 | 27 | 2 | 131.3 ms | 142.7 ms | 5.27 GB |
| [7B 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-8bit/tree/e7a14c151ced7fe168489d7eaf6c6525c9181c12) | 60 | 92 | 26 | 2 | 144.7 ms | 185.4 ms | 8.97 GB |

## Where 7B helped

Each row counts usable suggestions. The same cases are grouped by task, document type and cursor position.

| Group | Cases | 1.5B 8-bit | 7B 4-bit | 7B 8-bit |
| --- | ---: | ---: | ---: | ---: |
| Markdown structure | 33 | 30 | 28 | 28 |
| Facts and calculations | 33 | 19 | 24 | 24 |
| Short prose | 30 | 22 | 24 | 24 |
| Longer passages | 24 | 13 | 15 | 16 |
| Documentation | 40 | 30 | 31 | 30 |
| Notes | 40 | 27 | 30 | 31 |
| Reports | 40 | 27 | 30 | 31 |
| Text on both sides | 84 | 59 | 62 | 63 |
| End of file | 36 | 25 | 29 | 29 |

Compared with 1.5B, 7B 4-bit improved 15 cases and regressed on eight. In the study summary (`r14`), both 7B models assigned the correct number of participants to treatment. In the corrected total (`h26`), 1.5B supplied 47 as requested. Both 7B models invented details about the records removed.

On the 30 cases added in [round two](round2.md), the scores were 21, 21 and 22 respectively. These examples have already been reviewed. Small differences on this development set may not carry over to other writing.

## Method

We reused the [implementation check](round2.md#implementation-check) for 1.5B and replayed the same 120 fictional English examples in the same shuffled order for each 7B checkpoint. We used the same local OpenInline build in VS Code 1.148.0 with Markdown enabled, Additional Languages off and the default 24-token Markdown limit. Each request used responsive context, temperature zero and a 1,500 ms timeout. The warm oMLX 0.8.5 server used one slot with paged caching and speculative decoding disabled.

Each case ran once per model with the extension cache cleared. We timed the provider call, then applied and removed each returned insertion programmatically. Timings exclude rendering and editing. All 360 calls completed without errors or timeouts.

[Per-case results](qwen7.tsv) use the [round two](round2.md) digest format. Usable includes exact matches and alternatives that fit the surrounding text without edits or unsupported claims. One AI reviewer graded distinct insertions in context, retaining prior grades for identical outputs. These judgments are subjective and do not measure user acceptance.

We sampled the server process’s physical footprint every 100 ms from startup through the run on an M5 Ultra Mac Studio with 256 GB of memory. Decimal GB exclude VS Code, macOS and other processes. These peaks do not establish how much total RAM a smaller Mac needs.
