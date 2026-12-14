# OpenInline 0.9.0 benchmarks

Try **Resume Partial Completions** if you often accept a word, move the cursor and come back. For Go projects where the model misses methods on a type defined in another file, try **Go Related Types**. Both options default to off.

## Returning to a partial suggestion

With [Completion Cache](index.md#context-and-reuse) enabled, set `openInline.resumePartialCompletions` to `true`. If you accept `subtotal` from `subtotal + tax`, OpenInline can remember the offered ` + tax` when you move away and return in the same editor.

We compared 0.8.1 with the 0.9.0 preview in VS Code. Each trial inserted the first two characters of a suggestion. Times cover the provider callback when returning to that position, excluding rendering.

| Scenario | Cache hits in 0.8.1 | Cache hits in 0.9.0 | Median before → after |
| --- | ---: | ---: | ---: |
| Move away and back | 0/104 | 104/104 | 112 → 0.38 ms |
| Correct a typo before another request starts | 64/104 | 64/104 | 0.41 → 0.43 ms |
| Cancel the typo’s request, then delete the typo | 0/52 | 32/52 | 113 → 0.54 ms |

The other 20 interrupted cases needed a fresh request. OpenInline could only read part of the file, and deleting the typo changed the document version. Switching tabs also clears the saved partial position. The original 15-second expiry still applies.

In a separate offline test, we requested a suggestion elsewhere in the file before returning. Restoring the original read window recovered 12 missed suggestions in 192 large-file cases. Changing the surrounding text prevented reuse in every control.

## Does the remainder still work?

We compared the complete insertion after restoring the original remainder or requesting a new one. We selected gaps where every tested model produced enough text to leave a remainder. These results measure that opportunity. They do not predict how often users accept suggestions.

| Task | Trials | Restored | Generated again |
| --- | ---: | ---: | ---: |
| Go, passed the correctness checks | 396 | 216 | 182 |
| Markdown, judged usable in context | 156 | 114 | 85 |

Across the four Go checkpoints, restoring the suggestion helped on 37 trials and hurt on three. Markdown judgments included valid alternatives and involved a subjective review. Regenerating occasionally joined words across the cursor.

## Go Related Types

With [Definitions enabled](../configuration/index.md#go-context-across-files), set `openInline.goRelatedTypes` to `true`. For example, typing `order.Fi` narrows the added method signatures to names such as `Find` and `Filter`. A complete method name ranks first. Earlier calls help order the other matches.

On 96 synthetic Go tasks per checkpoint, we checked that the returned expression compiled and used the intended field or method. We replayed saved responses only when the prompt matched exactly.

| Context | Target expressions across four checkpoints |
| --- | ---: |
| Type definition alone | 80/384 |
| Definition and simple getters | 111/384 |
| Go Related Types | 236/384 |

Extra context can mislead the model. When the right call already appeared nearby, the expanded list reduced matches from 44 to 32 out of 48. In a separate test where a nearby call was misleading, keeping other methods available recovered 37 matches that a recent-names-only filter missed.

On 2,122 methods in the Go standard library, narrowing the list after two typed characters reduced the median prompt addition from 443 to 374 bytes. The target signature appeared in the same 1,854 cases. With the entire method name typed, giving exact matches priority recovered three more signatures, including `Set` on both `big.Float` and `big.Rat`. This measures what the prompt contained. A model can still choose the wrong method, especially when more than four names match.

## Test setup

We used MLX Community Qwen2.5-Coder 1.5B 8-bit and 7B 4-bit, plus the fused OpenInline Go FIM 1.5B 8-bit v0.1.0 and 7B 4-bit v0.1.0-rc1 prereleases. Only the two stock checkpoints ran Markdown. The original captures used an M5 Ultra Mac Studio, oMLX 0.8.5, greedy Qwen FIM and one warm model at a time. The editor tests used isolated VS Code 1.148.0 profiles.

[Per-model results and methodology](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.9) · [0.8.1 fresh requests](reuse.md#fresh-requests)
