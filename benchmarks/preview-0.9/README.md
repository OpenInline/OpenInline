# OpenInline 0.9.0 completion checks

The [editor comparison](https://docs.openinline.dev/performance/reuse/#returning-to-a-partial-suggestion) and Go selector results use live requests from the 0.9.0 preview at `b47da6f`. The editor baseline was the published 0.8.1 VSIX. We used oMLX 0.8.5 with one generation slot, prompt caching disabled, temperature zero, responsive context, automatic stopping and a three-second timeout. The generation limits were 128 tokens for Go and 24 for Markdown.

## Partial completions

For the separate insertion quality comparison, we used earlier captures from the [107 Go v2 cases](../heldout/behavior/README.md#go-correctness-suite-v2) and [120 Markdown gaps](../markdown/). We kept cases where every model produced at least five characters after trimming and four on its first line. This left 99 Go and 78 Markdown gaps.

We inserted the first two Unicode characters of each model’s own answer and verified that the cache offered the remainder. We graded the original answer and those same two characters followed by a fresh generation at the new cursor. The Markdown review reused previous decisions for identical answers and checked new alternatives in context. It was unblinded.

| Model | Go restored / 99 | Go fresh / 99 | Markdown restored / 78 | Markdown fresh / 78 |
| --- | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 46 | 34 | 55 | 41 |
| Qwen2.5-Coder 7B 4-bit | 54 | 47 | 59 | 44 |
| OpenInline Go FIM 1.5B 8-bit v0.1.0 | 52 | 46 | — | — |
| OpenInline Go FIM 7B 4-bit v0.1.0-rc1 | 64 | 55 | — | — |

Regeneration changed 150 of 396 Go answers and 75 of 156 Markdown answers. Only the restored answer passed on 37 Go and 33 Markdown trials. Only the fresh answer passed on three Go and four Markdown trials.

### Returning in VS Code

We sampled 20 Go cases per model, including 10 large files, and 12 Markdown cases per stock model. The interrupted scenario used every other case. We used temporary VS Code 1.148.0 profiles with instrumented copies of both packages. The provider ran against real document edits with zero debounce, Completion Cache, Cross Editor Cache and Stream Handoff enabled. Only 0.9.0 enabled Resume Partial Completions. We report nearest-rank percentiles. The baseline ran first for two checkpoints and second for the other two.

| Scenario | 0.8.1 hits | 0.9.0 hits | Median before → after | P95 before → after |
| --- | ---: | ---: | ---: | ---: |
| Move away and back | 0/104 | 104/104 | 113 → 0.42 ms | 471 → 0.57 ms |
| Request another suggestion in the same file, then return | 0/104 | 104/104 | 107 → 0.42 ms | 470 → 0.58 ms |
| Correct a typo before another request starts | 64/104 | 64/104 | 0.54 → 0.49 ms | 463 → 462 ms |
| Cancel the typo’s request, then delete the typo | 0/52 | 32/52 | 116 → 0.43 ms | 472 → 467 ms |

These times measure the provider callback on return. They exclude rendering and the intervening lookup. In all 364 paired trials, both versions sent identical initial prompts and produced identical first suggestions. We cleared the cache after each return and forced another request. Every hit matched the original remainder, and every miss matched the forced answer. None of the 104 cancelled requests returned stale text. Across the 728 initial and forced requests per version, median time was 108 ms in 0.8.1 and 111 ms in 0.9.0. The large speedup on return came from avoiding a request.

In a separate offline replay, requesting another suggestion at the start of the file recovered 180 of 192 partial completions in bounded views before the read-window fix and 192 after. All 360 whole-document views resumed in both versions. Edits at the start of the file or in the suffix blocked all 1,104 attempted restores.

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

### Live selector results

Each cell in the first four rows counts matches on the same 96 tasks. The timings pool all 384 requests per setting and exclude context lookup, grading and rendering.

| Model or timing | Definition | Getters | Related types |
| --- | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 20/96 | 27/96 | 59/96 |
| Qwen2.5-Coder 7B 4-bit | 22/96 | 30/96 | 63/96 |
| OpenInline Go FIM 1.5B 8-bit | 21/96 | 30/96 | 62/96 |
| OpenInline Go FIM 7B 4-bit | 17/96 | 24/96 | 52/96 |
| Median first text | 20.4 ms | 21.2 ms | 21.0 ms |
| Median completion | 36.2 ms | 36.2 ms | 44.7 ms |
| P95 completion | 72.7 ms | 74.8 ms | 90.5 ms |

Compared with getters, the expanded context gained 138 matches and lost 13. The timing difference includes changes in the amount of text generated. All 1,152 main-panel prompt and insertion hashes matched the earlier replay with the two-character filter.

### Competing method names

These separate controls are outside the 96-task score. In the first control, a nearby call suggested the wrong method. Related Types found the target 37/48 times, compared with 2/48 with getters.

In the other controls, the typed text was both a complete name and the prefix of several longer names. The exact name was declared last. We compared tied prefix matches with ranking the exact name first, keeping the same four-signature limit. The last two rows split the longer-name trials by the original position of the intended method.

| Target | Tied prefixes | Exact name first |
| --- | ---: | ---: |
| Exact name | 0/48 | 38/48 |
| Longer name | 38/48 | 34/48 |
| Longer name in the first three slots | 30/36 | 34/36 |
| Longer name in the fourth slot | 8/12 | 0/12 |

The fourth longer method dropped out of the prompt when the exact match took the first slot. These deliberately crowded examples measure the tradeoff. They do not estimate its frequency in ordinary code.

In an exploratory follow-up, allowing a fifth signature within the same byte budget improved longer-name matches from 34 to 36 out of 48, but exact matches fell from 38 to 35. We kept the four-signature limit. With that limit, typing the first distinguishing letter (the `F` in `ForKey`) raised longer-name matches to 45/48, including all 12 displaced cases. This changes the input and gives the model more information. All 96 repeat requests at the original four-signature limit reproduced the initial answers.

For the real-source check, we indexed 2,122 exported methods in 235 Go 1.27.5 standard library files. Among 835 targets that shared a two-character prefix with another method on the same receiver, both versions included the target 662 times. When more than four names shared the prefix, they included 102 of 206 targets. This check supplies definition locations directly and does not measure language-server accuracy.

## Offline checks

After `npm run build`, run `node --test test/scope.test.cjs test/context.test.cjs test/session.test.cjs test/document.test.cjs`. These tests cover competing prefixes, recent names, Unicode, permission changes, read-window shifts, cancellations and expiry. The [isolated editor suite](../../CONTRIBUTING.md#editor-tests) checks the outgoing prompt and accepts the restored remainder in VS Code using a local mock server.

## Repeat the Go selector benchmark

Use Node.js 22 or 24 and Go 1.22 or later. Run the following from the repository root.

```sh
npm run build
node benchmarks/preview-0.9/live.cjs --check
```

This offline check verifies every reference, a valid but incorrect field and an unknown method. It compiles the [checker](check.go) locally. The checker parses and type-checks candidate text without executing it.

To measure a **live** model, start an isolated loopback server with one generation slot and prompt caching disabled. Choose a Qwen FIM model listed by the server. Save each run outside the checkout.

```sh
node benchmarks/preview-0.9/live.cjs --live http://127.0.0.1:8000/v1 "$MODEL_ID" > "$D/selectors.json"
```

The runner uses synthetic code, sends no API key and refuses remote endpoints. It makes one warm-up request followed by 420 serial requests, rotating mode order within each group. The report omits source and generated text. It includes prompt and insertion hashes, prompt bytes, individual verdicts and timings in milliseconds. Times start with generation and exclude context lookup, snippet extraction, grading and display. Errors stop the run.

- **Main panel** compares definitions, simple getters and expanded context on the same 96 tasks per mode. The result is in `totals`.
- **Misleading earlier call** adds 12 tasks per mode. Check that an earlier call does not hide another useful method.
- **Crowded names** adds 12 exact-name tasks and 12 longer-name tasks per mode. A fourth mode, `prefixOnly`, restores the original ranking tie for this synthetic list without changing the cursor text. The longer target rotates through the first four slots. Giving the exact name priority can displace the fourth candidate. Compare both groups before judging that tradeoff.

The follow-up groups appear under `controls`. They stay outside the original 96-task score. With all 2,122 standard-library method names typed in full, the exact-name rule raised signature coverage from 1,931 to 1,934. This is an offline retrieval check.
