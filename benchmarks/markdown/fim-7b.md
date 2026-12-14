# Markdown FIM 7B v0.1.0-rc1

[Writing comparison](https://docs.openinline.dev/performance/markdown/#markdown-fim-7b) · [Aggregate counts](fim-7b.json)

## Checkpoints

We used [OpenInline 0.10.0](https://github.com/OpenInline/OpenInline/tree/dee373db9ca6376a032eec4677687d6ec939b734) and R5 step 78. The first two rows share the same local MLX conversion of [Qwen2.5-Coder 7B Base](https://huggingface.co/Qwen/Qwen2.5-Coder-7B/tree/0396a76181e127dfc13e5c5ec48a8cee09938b02), with 8-bit affine weights in groups of 64.

| Record | Model |
| --- | --- |
| `base` | Unadapted base |
| `adapter` | Same base with the [Markdown LoRA](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-LoRA/tree/a11b3878d6828be4a11d8331184a47965731f5da) |
| `fused8` | [Standalone MLX 8-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-MLX-8bit/tree/bd1b90839337c694614edc6d159a547aa5fe243b) |
| `fused4` | [Standalone MLX 4-bit](https://huggingface.co/OpenInline/Qwen2.5-Coder-7B-Markdown-FIM-MLX-4bit/tree/992726f5dff273e73b3cd4d9aa66d58b2a2b352c) |

## Scoring

We used [72 short gaps](cases.json), [18 passages](passages.json) and [30 additional gaps](holdout.json). The 120 English prompts cover 33 structure, 33 fact, 30 short prose and 24 passage cases. They helped select the checkpoint. Treat the results as exploratory.

We ran one prompt at a time with Qwen FIM, greedy decoding and a 24-token limit. The comparison uses the insertions left after OpenInline’s Markdown filters. We reused the base and adapter results from the checkpoint comparison and replayed the fused builds through the same filters.

One AI reviewer saw the surrounding text with model names hidden. We reused grades for identical insertions on the same prompt. The reviewer knew the earlier totals when scoring new alternatives. A useful suggestion fit without edits, even if incomplete. Silence earned no credit.

- `useful` counts all useful insertions. Subtract `proseAndPassages` to get the combined structure and facts count.
- `paired` counts prompts where only one of the base and adapter produced a useful suggestion. Gains and losses are relative to the base.
- `unresolved` covers a separate test of missing or conflicting facts in 18 fictional briefs. Silence was the desired outcome. Each brief contributed related prompts, so the 72 attempts are not independent.

The [later comparison with 1.5B](fim-1.5b.md#writing-review) includes this 7B adapter on 108 new writing prompts. The VS Code timings in that comparison cover the 1.5B models only. Our [earlier 7B timings](qwen7.md) cover unadapted models.
