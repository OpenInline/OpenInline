# Markdown FIM 1.5B v0.1.0-rc1

[Writing results](https://docs.openinline.dev/performance/markdown/#markdown-fim-15b) · [Aggregate counts and timings](fim-1.5b.json) · [Model collection](https://huggingface.co/collections/OpenInline/openinline-markdown-fim-15b-6b206dce1e60ed0d4456d1e2)

We used [OpenInline 0.10.0](https://github.com/OpenInline/OpenInline/tree/dee373db9ca6376a032eec4677687d6ec939b734), the Qwen FIM template, greedy decoding and a 24-token limit. The writing review and the VS Code benchmark used different prompts. Compare models within each test.

## Model revisions

- `base` is a local MLX 8-bit conversion of [Qwen2.5-Coder 1.5B Base](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B/tree/df3ce67c0e24480f20468b6ef2894622d69eb73b), with affine quantization in groups of 64.
- `LoRA` uses that same conversion with the [R5 step 52 adapter](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-LoRA/tree/b02eb6ec6da09b8b2aac8a9ffd014d0674ea6348). oMLX loaded all 196 projections.
- [MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-8bit/tree/4ac08d401fce162d955b17b773bbe72c699ae6c8) and [MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-4bit/tree/b95afb36a06f290b11a0d40be02382ae808c3304) were quantized separately after merging the adapter into the base.
- `seven` is the [7B writing adapter](fim-7b.md) on its own 8-bit base. It appears only in the writing comparison.

## Writing review

The original 120 English development prompts helped select step 52. The adapter produced 94 useful suggestions and the base produced 78. It gained 23 and lost seven. We kept this comparison separate from the subsequent [release evaluation](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Markdown-FIM-MLX-8bit/tree/v0.1.0-rc1).

The release evaluation used 72 new excerpts and 36 newly written gaps, split evenly across documentation, notes and reports. Some source projects recur. One AI reviewer scored anonymized suggestions after OpenInline filtering. A partial suggestion counted if it fit without edits. Silence earned no credit. Factual flags include unsupported additions. These are subjective judgments on a small sample. A lead here may not carry over to other documents.

The separate unresolved-facts check used 18 fictional briefs, two cursor positions and two conditions, missing and contradictory evidence. The 72 related prompts called for silence. An offer counts even if it avoids making a specific claim.

## VS Code benchmark

We installed the released VSIX in fresh profiles on VS Code 1.148.0, macOS 27.2.1 and an M5 Ultra Mac Studio with 256 GB of memory. Official oMLX 0.8.5 served one model at a time on loopback. We disabled the server prompt cache, burst decoding, extension completion cache and automatic warm-up.

Each run started a new server, discarded five warm-ups, then stepped through [72 short cases](cases.json) and [18 passages](passages.json) serially in the editor. A second pass reversed the model order. We observed the installed extension’s stream and provider return in memory. Every offered insertion was accepted with the editor command, checked against the surrounding document and undone. All 360 model and prompt pairs reproduced the same insertion or silence.

| Model | Offers / 90 | Exact / 90 | Matched LoRA / 90 | First text p50 / p95 | Offer ready p50 / p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Base 8-bit | 88 | 41 | 46 | 17.7 / 20.8 ms | 29.6 / 64.2 ms |
| Base with LoRA | 86 | 45 | 90 | 25.2 / 31.8 ms | 38.7 / 67.2 ms |
| Fused 8-bit | 86 | 45 | 84 | 19.3 / 24.8 ms | 33.2 / 59.7 ms |
| Fused 4-bit | 85 | 44 | 56 | 21.3 / 25.3 ms | 34.4 / 58.0 ms |

- Counts use one pass. Exact means a literal reference match. Agreement includes matching silence. An alternative can be useful even when the wording differs.
- One AI reviewer compared visible insertions in context, with alternatives shuffled and model labels omitted. The reviewer knew earlier results. The 90 prompts overlap the development set. Treat these grades as a check on editor behavior.
- Timings pool both passes and use nearest-rank percentiles. First text starts at stream dispatch and requires a nonempty chunk. Offer ready starts at provider entry and includes only suggestions. The [Markdown page](https://docs.openinline.dev/performance/markdown/#speed-and-memory-in-vs-code) uses all 180 provider calls per model, including silence. Neither measure includes typing delay, rendering or acceptance.
- The JSON records both cold first calls in milliseconds, server startup in seconds, median warm and peak server physical footprint in decimal GB sampled every 50 ms, and the two timing percentiles in milliseconds. Startup ends when the server lists the model. The first call loads the weights.
- Twelve extra number prompts tested for 15 or more identical consecutive digits. Eight extra gaps omitted or contradicted a utility reading or date. We excluded these from timing and quality totals. The base repeated a digit on seven of the 12 prompts. Each writing variant did so on one. No ordinary gap produced a digit run that long.
- Separate UI checks exercised Tab and undo, then interrupted six requests per model before text and six during streaming. No stale suggestion was accepted. A switching check alternated two fused 1.5B 8-bit models, [Go](https://huggingface.co/OpenInline/Qwen2.5-Coder-1.5B-Go-FIM-MLX-8bit/tree/v0.1.0) and Markdown, on one server.
