# Local autocomplete experiments for 0.5.0

These runs used an M5 Ultra Mac Studio with 256 GB of memory, oMLX 0.8.5, one generation slot and warmed public MLX checkpoints. All inference ran on loopback. The [local model comparison](local-models.tsv) records the mode, grade, first-text latency and insertion-ready latency for each Go and Markdown gap. In the model and context tables, `edit_sha256` hashes the UTF-8 insertion exactly as returned, including whitespace. Use it to compare a replay without sharing source text.

## Qwen3.5 on the local Responses endpoint

The default Responses instructions mark the cursor and ask for the smallest useful insertion. We sent the same 107 Go and 60 Markdown gaps to oMLX’s native `/v1/responses` endpoint. Two Qwen2.5-Coder FIM runs on the same machine provide controls.

| Checkpoint and mode | Go confirmed / 107 | Go inconclusive | Markdown usable / 60 | Median Go / Markdown | Peak server footprint |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B Q8, FIM | 48 | 0 | 40 | 163 / 92 ms | 3.24 GB |
| Qwen2.5-Coder 7B Q4, FIM | 56 | 0 | 42 | 299 / 112 ms | 5.93 GB |
| Qwen3.5 4B Q6, Responses | 2 | 3 | 22 | 267 / 75 ms | 6.89 GB |
| Qwen3.5 9B Q4, Responses | 9 | 0 | 36 | 491 / 108 ms | 8.56 GB |
| Qwen3.5 **Base** 4B Q6, Responses | 1 | 0 | 24 | 431 / 84 ms | 5.94 GB |
| Qwen3.5 **Base** 9B Q4, Responses | 2 | 0 | 24 | 411 / 117 ms | 7.49 GB |

On the instruction-tuned 4B checkpoint, 76 of 107 Go insertions began with a backtick. The 9B checkpoint often returned plain Go but still inserted the wrong code or continued past the gap. Markdown was more competitive, especially with 9B. All six configurations finished every request within the ten-second benchmark deadline; all confirmed Go passes arrived within the extension’s default three seconds. Memory is peak sampled server process footprint in decimal GB, including model loading. The default oMLX engine for the instruction checkpoints was the vision-language engine; the inputs contained only text. The Base conversions used the text engine. Both use server-side temperature 0 and thinking disabled.

A second template included one short worked example in the system instructions. On 4B it raised Go from 2 to 5 confirmed (two inconclusive), and Markdown from 22 to 36 usable. On 9B it reduced Go from 9 to 4 and Markdown from 36 to 33. We kept the shared production template. These diagnostic runs preceded the fix that discards an echoed cursor marker. Such an insertion was graded as returned.

We also ran both APIs on exactly the same four Qwen3.5 checkpoints with the same server settings. On the instruction-tuned models, Responses helped Markdown but reduced Go correctness. Native FIM on the two Base checkpoints reproduced their earlier frozen Go scores.

| Qwen3.5 checkpoint | Go confirmed, FIM → Responses | Markdown usable, FIM → Responses |
| --- | ---: | ---: |
| 4B Q6 | 10 → 2 | 8 → 22 |
| 9B Q4 | 29 → 9 | 16 → 36 |
| Base 4B Q6 | 32 → 1 | 26 → 24 |
| Base 9B Q4 | 35 → 2 | 29 → 24 |

Two further Go insertions on the instruction-tuned 9B FIM run were inconclusive. Markdown used a 24-token cap in every arm. Short or empty insertions can finish quickly, so interpret timing alongside quality.

Pinned instruction checkpoints: [4B, 6-bit](https://huggingface.co/mlx-community/Qwen3.5-4B-6bit/tree/fbb1092aa9daef007603ea9273cd24c225a409f1) and [9B, 4-bit](https://huggingface.co/mlx-community/Qwen3.5-9B-4bit/tree/8b2b98c00a6b4d291155e4890773ca8f769aee53). [Base conversions and Qwen2.5-Coder checkpoints](../heldout/behavior/model-comparison.md#checkpoints)

## Go prompt and stopping experiments

We varied one setting at a time on the same 107 frozen Go gaps. The first pass also timed all 512 gaps on the 1.5B checkpoint. The table reports confirmed passes and p95 insertion-ready time on the **107**. Each row should be compared with its own run’s baseline. Prefix and suffix limits count UTF-16 code units.

| Run and setting | 1.5B Q8 passes | 1.5B p95 | 7B Q4 passes | 7B p95 |
| --- | ---: | ---: | ---: | ---: |
| First pass, responsive baseline | 48 | 462 ms | 56 | 641 ms |
| Compact context | 44 | 454 ms | 54 | 455 ms |
| Preserve the exact suffix ending | 47 | 463 ms | 57 | 562 ms |
| Cap output at 32 tokens | 46 | 179 ms | 51 | 381 ms |
| Second pass, responsive baseline | 48 | 459 ms | 56 | 537 ms |
| Trim incomplete lines at the context edges | 46 | 440 ms | 59 | 673 ms |
| Anchor the prefix at a 128-character boundary | 47 | 457 ms | 56 | 543 ms |
| Adaptive stopping | 49 | 457 ms | 58 | 521 ms |
| Limit the suffix to 384 characters | 46 | 467 ms | 54 | 750 ms |
| Limit the prefix to 2,048 characters | 45 | 453 ms | 52 | 755 ms |

The 32-token cap reduced long waits on both models, but cost two confirmed solutions on 1.5B and five on 7B. The compact preset increased the number of correct 7B suggestions ready within 250 ms from 16 to 42, with two fewer total passes and one inconclusive case. Adaptive stopping added one or two passes here. Earlier [independent tests](../README.md#go-stopping-modes) found it could also cut off a needed second statement. OpenInline keeps responsive context, automatic stopping and a 128-token code limit as its defaults.

Some alternative suggestions could not be graded conclusively. The [per-gap records](context-language.tsv) preserve those verdicts and leave grades blank for Go gaps outside the correctness cohort. [Optional programming languages](../languages/README.md#openinline-050) use executable assertions.

## Editor latency

The [VS Code comparison](https://docs.openinline.dev/performance/extensions/#openinline-050-timing-check) measures provider callbacks on all 107 frozen Go gaps. We used isolated VS Code 1.148.0 profiles, zero debounce and a local request proxy. The tables include per-gap grades and timings with Burst Decode [Balanced](editor.tsv) and [Off](editor-off.tsv). The [matched prompt replay](crossed-prompts.tsv) ran the public-fixture prompts captured from each extension through the same generation client with Balanced batching. It excludes VS Code callback overhead.

## Prefix caching while typing

On 32 Go cases with long prefixes, we moved the cursor by 0, 1, 3, 5 and 8 characters into the reference answer. Each request asked for four tokens and a usage receipt from Qwen2.5-Coder 1.5B Q8. With a rolling context window the beginning of the prompt moves as the user types. The alternative rounds its start forward to the next absolute multiple of 128, within the same character budget.

| oMLX prefix cache | Window start | Median cached input tokens | Median first text | Median request time |
| --- | --- | ---: | ---: | ---: |
| 512 MB SSD + 256 MB hot tier | Rolling | 0 | 110 ms | 122 ms |
| Same cache | Anchored | 768 | 98 ms | 110 ms |
| Off | Rolling | 0 | 53 ms | 64 ms |
| Off | Anchored | 0 | 52 ms | 64 ms |

These medians cover the 128 follow-up requests per configuration and exclude the first request on each case. Anchoring improved cache reuse. Disabling the server cache was faster on this typing workload. Each arm started on a fresh server. This experiment measures short streaming requests, separate from OpenInline’s in-memory suggestion reuse. [Per-request receipts and timings](prefix-cache.tsv)

## oMLX Burst Decode

Each model ran on three fresh oMLX servers, with the prompt cache off and one generation slot. We varied only the server’s Burst Decode setting. The additional-language column covers the 24 new executable cases.

| Qwen2.5-Coder | Burst Decode | Correct Go within 250 ms / 107 | Go median / p95 | Additional languages median / p95 |
| --- | --- | ---: | ---: | ---: |
| 1.5B Q8 | Balanced | 44 | 161 / 457 ms | 122 / 123 ms |
| 1.5B Q8 | Light | 47 | 120 / 445 ms | 72 / 75 ms |
| 1.5B Q8 | Off | 48 | 106 / 438 ms | 23 / 44 ms |
| 7B Q4 | Balanced | 15 | 287 / 533 ms | 135 / 139 ms |
| 7B Q4 | Light | 20 | 269 / 553 ms | 82 / 87 ms |
| 7B Q4 | Off | 30 | 250 / 519 ms | 36 / 44 ms |

Within each checkpoint, all 131 insertions were identical across the three configurations. Overall Go passes stayed at 48 and 56. The short language checks stayed at 18/24 and 19/24. For a dedicated autocomplete server, Off delivered short insertions earlier. Long chat generations and multi-user throughput were outside the test. [Per-gap timings and verdicts](burst.tsv)

## Reproduce

1. Reconstruct the public 512-gap corpus using the [frozen suite instructions](../heldout/behavior/README.md). Set `GO_GAPS` to the resulting JSON file, `BASE` to the loopback API base including `/v1`, and `MODEL` to the loaded model ID. Set `OUT` to an existing directory outside the checkout.
2. Run `npm ci --ignore-scripts` and `npm run build` in the repository. The examples use an isolated server without a key. Run each checkpoint alone and configure server-side temperature 0 and thinking off for local Responses. The FIM runner sends temperature 0 directly.
3. Run the selected suite and write its JSONL outside the checkout.

```sh
node benchmarks/preview-0.5/replay.cjs "$BASE" "$MODEL" confirm 107 "$GO_GAPS" > "$OUT/context.jsonl"
node benchmarks/preview-0.5/responses.cjs "$BASE" "$MODEL" responses "$GO_GAPS" > "$OUT/responses.jsonl"
```

For a server setting comparison, run `replay.cjs "$BASE" "$MODEL" server 107 "$GO_GAPS"` once per configuration. For the cache experiment use `cache.cjs "$BASE" "$MODEL" rolling "$GO_GAPS"` or replace `rolling` with `anchored`; start each arm with its own cache directory.

The context runner rotates the order of the variants on each gap. For the first pass choose `explore` and use 512 for 1.5B or 107 for 7B. That pass used the runtime at `78dae85`, before the Python stopping fix. To reproduce it exactly, build that revision in a separate checkout, then copy the benchmark scripts and fixtures there. For the model comparison choose `fim`, `responses` or `example`. Both sides of every cursor, token limits and language-specific stopping rules come from OpenInline. The model comparison allows ten seconds and records failures separately.

Code alternatives were graded with the frozen Go behavioral checks. We reviewed additional-language insertions before applying the fixture assertions. Markdown alternatives were reviewed in their original context, reusing earlier grades for identical case/insertion pairs. Usability is a judgment. Scores describe a single pass on these fixtures and do not measure developer acceptance.
