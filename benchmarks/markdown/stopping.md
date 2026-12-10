# Markdown token limits and sentence stopping

Keep 24 tokens for short suggestions. Try 48 if long commands or repeated passages often end mid-line. Raising the limit did not improve the open-ended prose examples in this test.

## Token limits

We ran Qwen2.5-Coder 7B 4-bit on the [original 120 examples](round2.md) and 24 [longer examples](stopping.json). The latter include 12 open-ended prompts (`xp`), six command examples (`xc`) and six passages that follow an earlier pattern (`xr`). Only the commands and repeated passages have fixed answers.

| Tokens | Original median | Original P95 | Exact long insertions / 12 | Longer set P95 |
| ---: | ---: | ---: | ---: | ---: |
| 24 | 131 ms | 143 ms | 5 | 155 ms |
| 32 | 131 ms | 143 ms | 9 | 194 ms |
| 48 | 132 ms | 143 ms | 10 | 248 ms |
| 96 | 131 ms | 143 ms | 10 | 250 ms |
| 128 | 132 ms | 144 ms | 10 | 250 ms |

The original 120 insertions were identical at every limit, including 91 previously [graded as usable](qwen7.md). The 12 open-ended prompts also returned the same text across limits. In `xr23`, 24 tokens ended at “the nearest whole” while 32 allowed “the nearest whole number.” In `xc15`, the full quarterly report command took more than 32 tokens.

## Sentence boundaries

We added 18 targeted cases (`s`) to test abbreviations, numbered lists, fenced code and multi-sentence prose. We ran the 162 cases with sentence stopping disabled and again with the revised rules. Both variants retained the line break, suffix and special marker stops.

| Tokens | Prior P95 | Without sentence stops P95 | Revised P95 |
| ---: | ---: | ---: | ---: |
| 24 | 143 ms | 146 ms | 144 ms |
| 48 | 143 ms | 264 ms | 144 ms |
| 128 | 144 ms | 354 ms | 144 ms |

This table covers only the original 120 cases. Disabling sentence stops changed 22 of the 120 insertions at 24 tokens. For example, the answer in `r18` continued past “causality” and made unsupported claims about the study.

The revised rules kept all 120 original insertions at each tested limit. On the targeted set, six suggestions continued past a period that the prior rules treated as a sentence ending. Examples include `Ms. Julia Hart` and `2. Install the dependencies.` We replayed recorded stream chunks through the prior rules to check these cases. The targeted examples helped develop the rules and are not an independent quality test.

## Repetition

At 128 tokens, the command in `xc18` repeated switches until the server reached its limit after 676 ms. The revised rules detected a sequence of negated switches and withheld the suggestion after 253 ms. At 48 tokens the filter also caught the loop. At 24 tokens the command was already cut short before the loop began.

We also tested Qwen2.5-Coder 1.5B 8-bit with the revised rules at 24 tokens. Of the original 120 insertions, only `n12` and `h14` changed. The filter withheld a repeated lunch order and a repeated city name. Both were previously graded as rejected.

## Method and data

We used the [same checkpoints and editor setup](qwen7.md#method) as the Qwen comparison. Each run used a warm model, greedy decoding and a 1,500 ms timeout. A test hook called the provider, applied each returned insertion and verified that removing it restored the document. Provider timings exclude rendering and editing. Each case ran once per configuration. Percentiles use nearest rank. Example commands were never executed.

[Per-case timings](stopping.tsv) list the token limit, case ID, milliseconds, insertion length, [digest](round2.md) and stop reason. The first three configurations below use 7B 4-bit. The digest includes the case ID, so compare rows with the same ID.

| Run | Cases per limit | Token limits |
| --- | ---: | --- |
| `prior` · original behavior | 144 | 24, 32, 48, 96, 128 |
| `line` · sentence stopping disabled | 162 | 24, 48, 128 |
| `new` · revised stopping and repetition detection | 162 | 24, 48, 128 |
| `small` · revised rules on 1.5B | 162 | 24 |

The original 120 cases come from `cases.json`, `passages.json` and `holdout.json`, in that order. Append the relevant cases from `stopping.json` and shuffle the combined list with Python’s `random.Random(4107).shuffle`. The prior runs shuffled the original and longer sets separately. A local stop reason takes precedence over a simultaneous server finish reason.
