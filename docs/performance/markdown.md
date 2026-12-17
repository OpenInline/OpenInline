# Markdown completion benchmarks

If you write Markdown occasionally, try your existing FIM model first. For English notes, reports and documentation, you can [select a separate writing model](../configuration/languages.md#use-a-different-model-for-writing) without changing your coding model.

!!! note "OpenInline 0.11.0 · Pending"
    Both sizes of **Markdown FIM v0.2.0** are available for [oMLX](../providers/omlx.md#markdown-fim-15b) and [llama.cpp](../providers/llama-cpp.md#markdown-fim-15b). We haven’t measured them in the released extension yet. The tables below cover **v0.1.0-rc1** or unadapted models.

## Markdown FIM 1.5B

For a smaller download, start with [OpenInline Markdown FIM 1.5B 8-bit](../providers/omlx.md#markdown-fim-15b) on Apple silicon. With llama.cpp, try [GGUF Q8_0](../providers/llama-cpp.md#markdown-fim-15b).

In the v0.1.0-rc1 test, the 4-bit MLX build used 0.75 GB less peak server memory than the 8-bit build. It tied the unadapted 1.5B base on writing quality. The [7B adapter](#markdown-fim-7b) gave more useful suggestions and made fewer factual errors.

### Writing quality across both sizes

We compared the [1.5B prerelease](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-LoRA/tree/v0.1.0-rc1) and 7B prerelease, both v0.1.0-rc1, on 108 new English gaps after checkpoint selection. One AI reviewer scored anonymized insertions after OpenInline 0.10.0 ([`dee373d`](https://github.com/OpenInline/OpenInline/commit/dee373db9ca6376a032eec4677687d6ec939b734)) filtered the responses. Useful partial suggestions counted. Silence earned no credit. The sample is small and some source projects recur.

| Model | Useful / 108 | Factual errors / 108 |
| --- | ---: | ---: |
| Qwen2.5-Coder 1.5B Base, MLX 8-bit | 45 | 25 |
| 1.5B Base with Markdown LoRA | 52 | 26 |
| Markdown FIM 1.5B 8-bit | 54 | 26 |
| Markdown FIM 1.5B 4-bit | 45 | 25 |
| 7B Base with Markdown LoRA | 69 | 18 |

**Check numbers, dates and instructions.** The fused 1.5B 8-bit model offered text on all 72 separate prompts with missing or conflicting facts. In VS Code, it suggested 24 zeros in a row on one of 12 numeric stress prompts, even with the default 24-token limit. OpenInline 0.10.1 [filters runs like this in prose](../troubleshooting/index.md#markdown-suggestions), but it cannot verify a number against the facts.

Two examples from the 8-bit build show why context matters. The <mark>highlighted text</mark> is the suggestion.

- The notes moved keyboard navigation to the next sprint and kept color contrast in this one. The model correctly filled in “Deferred: <mark>keyboard navigation</mark>.”
- Outages fell from four to two. The model wrote “The number of outages <mark>per month is the same</mark> from May to June.”

### Speed and memory in VS Code

We ran 90 public Markdown gaps twice per model with the v0.1.0-rc1 weights and their base in VS Code using OpenInline 0.10.0 ([`dee373d`](https://github.com/OpenInline/OpenInline/commit/dee373db9ca6376a032eec4677687d6ec939b734)) and oMLX 0.8.5 on an M5 Ultra Mac Studio. One AI reviewer assessed the visible suggestions on these previously used development prompts. Timings include all warm requests, even when OpenInline returned no suggestion. They exclude typing delay and rendering.

| Model | Useful / 90 | Median | p95 | Peak server memory |
| --- | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B Base, MLX 8-bit | 62 | 29.9 ms | 64.8 ms | 2.42 GB |
| 1.5B Base with Markdown LoRA | 73 | 38.5 ms | 60.7 ms | 2.51 GB |
| Markdown FIM 1.5B 8-bit | 72 | 33.0 ms | 59.2 ms | 2.45 GB |
| Markdown FIM 1.5B 4-bit | 62 | 33.7 ms | 56.1 ms | 1.70 GB |

With the fused 1.5B 8-bit Go and Markdown models on one server, the first call to each took about a second. The next ten alternating requests took 21–42 ms each. The server peaked at 4.24 GB with both loaded. [Test setup, model revisions and results](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/markdown/fim-1.5b.md)

## Markdown FIM 7B

[OpenInline Markdown FIM 7B v0.1.0-rc1](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-LoRA/tree/v0.1.0-rc1) was the model in this comparison. [Select it for Markdown](../configuration/languages.md#use-a-different-model-for-writing) to keep your coding model unchanged. See the [oMLX](../providers/omlx.md#markdown-fim-7b) and [llama.cpp](../providers/llama-cpp.md#markdown-fim-7b) setup instructions.

On the [108 new writing prompts](#writing-quality-across-both-sizes), the 7B adapter produced 69 useful suggestions, compared with 52 for the 1.5B adapter. We tested the two adapters on their respective 8-bit bases.

On the earlier 120 development prompts, the 7B Markdown LoRA helped most with prose and longer passages. Against the base model, it gained 14 useful completions and lost 5. The combined score for structure and facts stayed the same. Structure fell from 28/33 to 27/33, while facts rose from 25/33 to 26/33.

| Model | Useful / 120 | Prose and passages / 54 | Structure and facts / 66 |
| --- | ---: | ---: | ---: |
| Qwen2.5-Coder 7B Base, MLX 8-bit | 91 | 38 | 53 |
| Same base with Markdown LoRA | 100 | 47 | 53 |
| Fused Markdown MLX 8-bit | 99 | 47 | 52 |
| Fused Markdown MLX 4-bit | 99 | 46 | 53 |

**Check the evidence before accepting.** In one report, the model reused May’s electricity figure for June even though June was marked unmeasured. On a separate set of missing or conflicting facts, the adapter offered text on 68 of 72 prompts where silence was appropriate.

We used OpenInline 0.10.0 ([`dee373d`](https://github.com/OpenInline/OpenInline/commit/dee373db9ca6376a032eec4677687d6ec939b734)) with greedy decoding and a 24-token limit. One AI reviewer scored the visible suggestions with model names hidden. Useful partial insertions counted if they fit without edits. Silence earned no credit. These development prompts helped select the checkpoint, so the scores do not measure user acceptance. [Results and model revisions](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/markdown/fim-7b.md)

The following examples and the switching study use unadapted Qwen2.5-Coder checkpoints.

## Completion examples

The <mark>highlighted text</mark> came from Qwen2.5-Coder 7B 4-bit with the default 24-token limit. These excerpts come from separate writing tests in Markdown files in VS Code. The examples use fictional projects.

### Notes and reports

**Explaining compression**

Imagine a document in which the same long phrase appears hundreds of times. Instead of storing the phrase each time, <mark>we can store the phrase once and use a reference to it each time it appears.</mark>

**Writing a survey**

Avoid asking two questions at once. For example, instead of asking “Was the guide clear and useful?”, <mark>ask “Was the guide clear?” and “Was the guide useful?”</mark>

**Interpreting an experiment**

The team changed both the order of the questions and the wording of the response options. More participants completed the revised form.

We cannot tell whether <mark>the change in order or the change in wording caused the increase in completion rate.</mark>

The next trial will change one thing at a time.

**Recommending a change**

Most support requests were about password resets. To reduce repeat questions, we recommend <mark>adding a link to the password reset page on your site.</mark>

### Issues and acceptance criteria

**User story**

An owner may archive the wrong project.

<mark>As a project owner, I want to restore an archived project so that I can continue working on it.</mark>

Only project owners can restore projects.

**Acceptance criteria**

Given a save request is already in progress<br>
When I click Save a second time<br>
Then <mark>the request is not sent a second time</mark>

<details markdown="1">
<summary>Earlier Qwen2.5-Coder and other MLX comparisons</summary>

## Markdown quality and latency

See the [0.6.0 editor replay](results.md#markdown) for results with Burst Decode off, including CPU time and memory.

The original comparison used three MLX Community checkpoints on the same 120 English examples in VS Code. Each model ran alone with a 24-token output limit. The set included 40 documentation examples, 40 notes and 40 reports.

| Qwen2.5-Coder | Usable / 120 | Median | P95 | Peak server memory |
| --- | ---: | ---: | ---: | ---: |
| 1.5B 8-bit | 84 | 87 ms | 91 ms | 2.43 GB |
| 7B 4-bit | 91 | 131 ms | 143 ms | 5.27 GB |
| 7B 8-bit | 92 | 145 ms | 185 ms | 8.97 GB |

Compared with 1.5B, 7B 4-bit improved 15 examples and regressed on eight. It gained three usable suggestions each on notes and reports, and one on documentation. On the 84 gaps with text on both sides, it scored 62 against 59. The other 36 gaps were at the end of a file.

An exact answer or an alternative that fit without edits counted as usable. One AI reviewer assessed the alternatives in context. These scores are subjective and do not measure user acceptance. Both 7B models occasionally invented details. Check facts and numbers before accepting a suggestion.

### Other MLX checkpoints

A separate warm model replay used 60 gaps in documentation, notes and reports with the same 24-token limit. Each checkpoint ran once per gap on the M5 Ultra. Usable suggestions include exact answers and alternatives reviewed for fit and factual consistency. The timing includes empty responses and excludes the editor.

| Checkpoint | Exact / 60 | Usable / 60 | Median / p95 |
| --- | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 22 | 40 | 86 / 89 ms |
| Qwen2.5-Coder 7B 4-bit | 24 | 42 | 110 / 145 ms |
| Qwen2.5-Coder 14B 4-bit | 27 | 42 | 162 / 272 ms |
| Qwen3.5 Base 4B 6-bit | 16 | 26 | 49 / 138 ms |
| Qwen3.5 Base 9B 4-bit | 15 | 29 | 58 / 147 ms |
| Seed-Coder Base 8B mixed 3/4-bit | 23 | 34 | 134 / 146 ms |
| Mellum Base 4B 4-bit | 21 | 29 | 103 / 112 ms |
| Mellum DPO All 4B 8-bit | 23 | 34 | 47 / 127 ms |

Qwen2.5-Coder 14B matched three more references than 7B, but both produced 42 usable suggestions. Mellum DPO had the shortest median and eight fewer usable suggestions than 7B. These timings span separate runs. [Per-gap grades and timings](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/markdown/model-comparison.tsv) · [Exact model revisions](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/heldout/behavior/model-comparison.md#checkpoints)

</details>

## How long should a suggestion be?

Start with the default 24 tokens. With the unadapted Qwen2.5-Coder 7B 4-bit model, raising the limit to 32, 48, 96 or 128 returned the same text on all 120 examples. For longer commands and repeated passages, try 48 tokens. On 12 examples written to test longer insertions, exact matches rose from 5 at 24 tokens to 9 at 32 and 10 at 48. Higher limits added no matches.

We also tried letting the model continue past the first sentence. At 128 tokens, P95 latency rose from 144 ms to 354 ms on the original set. Some suggestions repeated the surrounding text. The [revised stopping rules](../configuration/languages.md#markdown) kept the 144 ms P95 and let suggestions continue past abbreviations such as `Dr.` and periods in fenced commands.

In one command example, the model kept repeating flags. At 128 tokens OpenInline withheld the suggestion after 253 ms. The earlier build returned the repeated flags after 676 ms. See the [stopping trials](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/markdown/stopping.md) for examples and limitations.

## Switching between Go and Markdown

This earlier test used Qwen2.5-Coder 1.5B Base 8-bit for Go and 7B Base 4-bit for Markdown. We kept both on one oMLX server and compared switching languages with opening another file of the same language. For the two fine-tuned 1.5B models, see the [OpenInline 0.10.0 switching results](#speed-and-memory-in-vs-code). Each row covers 64 fresh requests on 32 distinct gaps, tested in both opening orders.

| Tab change | Median | P95 |
| --- | ---: | ---: |
| Go → Go | 152 ms | 298 ms |
| Markdown → Go | 157 ms | 298 ms |
| Markdown → Markdown | 79 ms | 137 ms |
| Go → Markdown | 80 ms | 142 ms |

For each prompt, we subtracted the same-language time from the cross-language time. The median paired difference was under 2 ms in each direction. The table shows each group’s median separately. These prompts differ from the 120-example writing test above.

### Memory and first use

With both models loaded, median oMLX memory use was **6.76 GB** during repeated switches. Peak usage was **7.73 GB**. Each model loaded once per session. All 344 requests across six sessions used the expected model and token limit, with no errors or timeouts.

With warm-up off, the first request for each unloaded model took 0.77–0.98 seconds. Optional `openInline.warmUpModel` starts loading when you open a supported file. It helps if you read before typing. Typing immediately still incurred the load time.

These figures cover the oMLX process alone. Leave room for macOS, VS Code and other applications. A server that evicts one model to load the other may incur that delay on every switch. If memory is tight, [use one default model](../configuration/models.md#choose-a-model-by-language) for both languages.

## Test setup

For the earlier base-model tests, we used a local OpenInline preview build, VS Code 1.148.0 and oMLX 0.8.5 on an M5 Ultra Mac Studio with 256 GB of memory. We used responsive context, temperature zero, one request slot, ordinary decoding and no paged cache. Go had a 128-token limit. Markdown used 24 tokens except in the length and stopping trials. Provider timings include empty results and exclude tab activation and rendering. Memory is the sampled macOS physical footprint in decimal GB.

See the [Markdown examples and scores](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/markdown/qwen7.md) and [switching measurements](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/markdown/switching.md) for checkpoint revisions, timings and methods.
