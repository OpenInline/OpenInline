# OpenInline 0.9.0 completion checks

The [editor comparison](https://docs.openinline.dev/performance/insights/) uses live captures from the 0.8.1 and 0.9.0 previews. Follow-up checks replay the recorded chunks with the current code. The original server used a single generation slot, disabled prompt caching, temperature zero, responsive context, automatic stopping and a three-second timeout. The generation limits were 128 tokens for Go and 24 for Markdown.

## Partial completions

Start from the [107 Go v2 cases](../heldout/behavior/README.md#go-correctness-suite-v2) and [120 Markdown gaps](../markdown/). Keep the same cases for all models in each language. Every initial suggestion must have at least five characters after trimming and four on its first line. This leaves 99 Go and 78 Markdown gaps.

Insert the first two Unicode characters of each model’s own answer. Confirm that it offers the remainder. Compare the original answer with those two characters followed by a fresh generation at the new cursor. Grade the complete insertion in both cases. The Markdown review reused previous decisions for identical answers and checked new alternatives in context. It was unblinded.

| Model | Go restored / 99 | Go fresh / 99 | Markdown restored / 78 | Markdown fresh / 78 |
| --- | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 46 | 34 | 55 | 41 |
| Qwen2.5-Coder 7B 4-bit | 54 | 47 | 59 | 44 |
| OpenInline Go FIM 1.5B 8-bit v0.1.0 | 52 | 46 | — | — |
| OpenInline Go FIM 7B 4-bit v0.1.0-rc1 | 64 | 55 | — | — |

Regeneration changed 150 of 396 Go answers and 75 of 156 Markdown answers. Only the restored answer passed on 37 Go and 33 Markdown trials. Only the fresh answer passed on three Go and four Markdown trials.

The live editor comparison sampled 20 Go cases per model and 12 Markdown cases per stock model. The interrupted scenario used every other case. All 104 cancelled requests across the two versions returned no stale text. The separate read-window replay requested another suggestion at the start of each file. Of 192 bounded views, 180 resumed before the fix and 192 after. All 360 whole-document views resumed in both versions. Separate edits at the start of the file and at the suffix blocked all 1,104 attempted restores.

## Go selectors

Each checkpoint saw 12 examples in each of eight groups. We supplied a sibling file containing the receiver declaration and the candidates. For each insertion, Go’s parser and type checker checked both files. A match required the expected selector or call in a single return statement after normalizing comments, parentheses and whitespace. Other well-typed expressions received no credit on this test.

| Scenario | Definition | Getters | Related types |
| --- | ---: | ---: | ---: |
| No-argument method | 0 | 30 | 30 |
| Method with an argument | 0 | 0 | 29 |
| Two typed characters | 0 | 0 | 45 |
| Earlier use of the correct method | 44 | 44 | 32 |
| Interface method | 0 | 0 | 20 |
| Field on a related struct | 0 | 0 | 40 |
| Getter competing with the intended field | 0 | 1 | 4 |
| Plain field | 36 | 36 | 36 |

The initial expanded list scored 232/384. The preview now filters added signatures after two typed characters. We used the matching follow-up captures for those 48 prompts and the original responses for the other 336. The target count increased from 41 to 45 on the 48 typed prompts, with one gain on each checkpoint. This was an exploratory follow-up on the same examples. We have no fresh latency measurement for the revised implementation.

A separate control used a misleading earlier method. Filtering solely by earlier usage scored 0/48, compared with 37/48 when other candidates stayed available. We therefore use nearby names for ranking only.

For the real-source check, we indexed 2,122 exported methods in 235 Go 1.27.5 standard library files. Among 835 targets that shared a two-character prefix with another method on the same receiver, both versions included the target 662 times. When more than four names shared the prefix, they included 102 of 206 targets. This check supplies definition locations directly and does not measure language-server accuracy.

## Offline checks

After `npm run build`, run `node --test test/scope.test.cjs test/context.test.cjs test/session.test.cjs test/document.test.cjs`. These tests cover competing prefixes, recent names, Unicode, permission changes, read-window shifts, cancellations and expiry. The [isolated editor suite](../../CONTRIBUTING.md#editor-tests) checks the outgoing prompt and accepts the restored remainder in VS Code using a local mock server.
