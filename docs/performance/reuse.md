# Editor optimizations

| If you often… | Try | Tradeoff |
| --- | --- | --- |
| Switch tabs to check a detail | [Cross Editor Cache](#returning-to-a-file) | The file must stay open and unchanged. |
| Accept a word and move away | [Resume Partial Completions](#returning-to-a-partial-suggestion) | Return before the offer expires ([30 seconds by default](measure.md#economy-mode)). |
| Type through a slow response | [Typing delay](#typing-and-corrections) | Fewer requests, a longer wait after you pause. |
| Call methods defined elsewhere | [Go Related Types](#go-related-types) or [Additional Language Definitions](#cross-file-definitions) | More context can help with names but can also distract the model. |

Use [Guided Setup](../configuration/index.md#guided-setup) to review optional settings. Check [fresh and reused offers](measure.md#compare-models-and-languages) separately in the dashboard. [Compare fresh Go requests](go-fim.md#fresh-requests){ #fresh-requests } to see what the model does without reuse.

## Cross-file definitions

With [Additional Language Definitions](../configuration/context.md#definitions-for-additional-languages), OpenInline can send excerpts from other files to your configured server. Leave this off when you want suggestions based only on the current file.

In OpenInline 0.11.0 ([`3ea75d7`](https://github.com/OpenInline/OpenInline/commit/3ea75d7a2db86f041f1292c7b3d619e4dd49660c)), we hid a method name in a second file and asked for a completion after a dot or two typed characters. Providing the definition raised exact matches from **9/192 to 188/192**. When we supplied unrelated code instead, matches fell from 22 to 21 on 24 separate requests.

The test reused 12 synthetic examples across languages and models. VS Code supplied TypeScript and JavaScript definitions. A test provider supplied locations for Java, Python and Rust. In a separate timing run on 144 targeted pairs, the median increase was **10 ms**, including changes in generation time. These cases deliberately favored lookup. [Test conditions and results](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/languages/README.md#cross-file-definitions-in-vs-code)

<a id="openinline-08x-benchmarks"></a>

## Returning to a file

We requested a Go completion, switched to a second editor, then returned to the same cursor. Each model saw 12 different gaps. The table shows the median time for the second request in VS Code.

| Model | 0.7.1 | 0.8.0 | 0.8.0 with cross-editor reuse |
| --- | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 81.8 ms | 80.7 ms | 0.35 ms |
| Qwen2.5-Coder 7B 4-bit | 217.0 ms | 218.3 ms | 0.48 ms |
| OpenInline Go FIM 1.5B 8-bit | 81.7 ms | 81.7 ms | 0.48 ms |
| OpenInline Go FIM 7B 4-bit | 216.2 ms | 197.3 ms | 0.47 ms |

The cache returned the original insertion on **48 of 48 revisits** without a second server request. These were deliberately favorable conditions. The first suggestion had finished, both files stayed open, and we returned within 15 seconds. OpenInline rechecked the file before reuse. A changed document, an expired entry or a suggestion that used another file’s declarations can require a new request. [How reuse works](measure.md#context-and-reuse)

## Returning to a partial suggestion

With [Completion Cache](measure.md#context-and-reuse) enabled, set `openInline.resumePartialCompletions` to `true`. If you accept `subtotal` from `subtotal + tax`, OpenInline can remember the offered ` + tax` when you move away and return in the same editor.

We compared the 0.8.1 release with the 0.9.0 preview in VS Code. Each trial inserted the first two characters of a suggestion. Times cover the provider callback on return, excluding rendering.

| Scenario | Cache hits in 0.8.1 | Cache hits in 0.9.0 | Median before → after |
| --- | ---: | ---: | ---: |
| Move away and back | 0/104 | 104/104 | 113 → 0.42 ms |
| Request another suggestion in the same file, then return | 0/104 | 104/104 | 107 → 0.42 ms |
| Correct a typo before another request starts | 64/104 | 64/104 | 0.54 → 0.49 ms |
| Cancel the typo’s request, then delete the typo | 0/52 | 32/52 | 116 → 0.43 ms |

After a cancelled request, 20 of 52 returns still needed a fresh suggestion. In these large Go files, OpenInline could only read part of the document. Deleting the typo changed its version, so OpenInline could no longer verify the saved position. None of the 104 cancelled requests across both versions returned stale text.

Switching tabs clears the partial position. Returning to it never extends the original cache lifetime.

## Does the remainder still work?

We used earlier captures from [`e6762dd`](https://github.com/OpenInline/OpenInline/commit/e6762dde92006360d7a57544d50cb0bc066e080a) to grade the complete insertion after restoring the original remainder or requesting a new one. We selected gaps where every tested model produced enough text to leave a remainder. These results measure that opportunity. They do not predict how often users accept suggestions.

| Task | Trials | Restored | Generated again |
| --- | ---: | ---: | ---: |
| Go, passed the correctness checks | 396 | 216 | 182 |
| Markdown, judged usable in context | 156 | 114 | 85 |

Across the four Go checkpoints, restoring the suggestion helped on 37 trials and hurt on three. Markdown judgments included valid alternatives and involved a subjective review. Regenerating occasionally joined words across the cursor.

## Typing and corrections

We replayed 48 three-character sequences and 12 corrections with a wrong character and a backspace. Each sequence started with a fresh session cache and made four provider calls, about 80 ms apart. We cancelled unfinished calls before editing. Timings start at the **last** call in each sequence. A matching suggestion can already be waiting in memory.

| Qwen2.5-Coder | Settings | Requests | Median | P95 |
| --- | --- | ---: | ---: | ---: |
| 1.5B 8-bit | 0.7.1 | 86 | 0.52 ms | 75 ms |
| | 0.8.0 | 86 | 0.56 ms | 75 ms |
| | 8 ms handoff | 87 | 0.54 ms | 75 ms |
| | 100 ms typing delay | 60 | 192 ms | 548 ms |
| 7B 4-bit | 0.7.1 | 211 | 257 ms | 809 ms |
| | 0.8.0 | 211 | 258 ms | 807 ms |
| | 8 ms handoff | 206 | 258 ms | 809 ms |
| | 100 ms typing delay | 60 | 319 ms | 885 ms |

The optional handoff gave a pending stream up to 8 ms to catch up. It rarely helped at this typing speed. A 100 ms delay cut the number of requests on 7B by 72%, but the last request started later. **Leave the delay at zero for the quickest response.** If request volume matters more, try [Economy Mode](measure.md#economy-mode) or a [language-specific delay](../configuration/models.md#tune-generation-by-language).

Including both fused Go models, we cancelled 2,005 of 3,840 callbacks before the next edit. None returned text after cancellation. The two versions produced identical final edits on all 240 default sequences. [Full typing, CPU and memory results](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.8#typing-in-vs-code)

When you type during a definition lookup, OpenInline can cancel before it sends a request. In a [controlled test](results.md#go-context-and-cancellation), 0.6.0 avoided all 48 requests cancelled during lookup. Work already sent to the server can still consume model time.

## Go Related Types

With [Definitions enabled](../configuration/context.md#go-context-across-files), set `openInline.goRelatedTypes` to `true`. For example, typing `order.Fi` narrows the added method signatures to names such as `Find` and `Filter`. A complete method name ranks first. Earlier calls help order the other matches.

We used the 0.9.0 preview and 96 synthetic Go tasks per checkpoint to check that the returned expression compiled and used the intended field or method. All three settings ran live with the same cases.

| Context | Target expressions across four checkpoints |
| --- | ---: |
| Type definition alone | 80/384 |
| Definition and simple getters | 111/384 |
| Go Related Types | 236/384 |

Median generation time rose from 36.2 ms with getters to 44.7 ms with Related Types. This excludes definition lookup and rendering. Extra context can mislead the model. When the right call already appeared nearby, the expanded list reduced matches from 44 to 32 out of 48. When the nearby call was misleading, matches improved from 2 to 37 out of 48.

In a separate test with crowded method lists, ranking the exact name first raised exact-call matches from 0 to 38 out of 48. Matches for longer methods fell from 38 to 34 out of 48. The four-signature limit sometimes pushed the intended method out of the prompt. If you want a longer name, try typing one more letter. For example, typing the `F` in `ForKey` narrowed the list to the intended method and raised matches to 45 out of 48 in a follow-up test.

On 2,122 methods in the Go standard library, narrowing the list after two typed characters reduced the median prompt addition from 443 to 374 bytes. The target signature appeared in the same 1,854 cases. With the entire method name typed, giving exact matches priority recovered three more signatures, including `Set` on both `big.Float` and `big.Rat`. This measures what the prompt contained. A model can still choose the wrong method, especially when more than four names match.

<details markdown="1">
<summary>Earlier Go method signature and Rust experiments · 0.8.0</summary>

### Go method signatures

The model can see a struct’s fields in a type excerpt. If the code calls a method defined farther down the file, the name can be missing. The 0.8.0 preview tested [Go Method Signatures](../configuration/context.md#go-context-across-files) with 12 method calls and 12 field selections per checkpoint.

| Model | Methods, type only | Methods, with signatures | Fields, type only | Fields, with signatures |
| --- | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 0 | 6 | 9 | 10 |
| Qwen2.5-Coder 7B 4-bit | 0 | 4 | 10 | 10 |
| OpenInline Go FIM 1.5B 8-bit | 0 | 8 | 8 | 10 |
| OpenInline Go FIM 7B 4-bit | 0 | 5 | 7 | 8 |

These are exact matches on synthetic prompts. We deliberately chose names that were hard to guess and provided two methods to choose from. The field prompts received unrelated methods. All four models missed every target without the sibling declaration. Real projects can have many more methods, and the option adds prompt text.

### Rust

On 39 [Rust development cases](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.8#rust), the 1.5B model passed 27 assertions with Rust rules compared with 24 using generic rules. The 7B model went from 22 to 26. The improvements included finishing a multiline expression and preserving the `)?` already present after a nested call. These synthetic cases helped us tune the rules. [Enable Rust for saved files](../configuration/languages.md#languages-and-file-types).

</details>

## Test setup

<details markdown="1">
<summary>Partial completions and Go Related Types · 0.9.0</summary>

We tested partial completion timing and Go Related Types on 0.9.0 ([`b47da6f`](https://github.com/OpenInline/OpenInline/commit/b47da6f0812873bd74c76e805ef4ab34cd1c2f4c)). The editor baseline used the published 0.8.1 extension ([`3017bab`](https://github.com/OpenInline/OpenInline/commit/3017bab0a4aa8250fdfbe184bd0560d6fccc0e93)).

We used MLX Community Qwen2.5-Coder 1.5B 8-bit and 7B 4-bit, plus the fused OpenInline Go FIM 1.5B 8-bit v0.1.0 and 7B 4-bit v0.1.0-rc1 prereleases. Only the two stock checkpoints ran Markdown. We used an M5 Ultra Mac Studio, oMLX 0.8.5, greedy Qwen FIM and one warm model at a time. For each checkpoint, both isolated VS Code 1.148.0 profiles enabled Completion Cache, Cross Editor Cache and Stream Handoff. Only 0.9.0 enabled Resume Partial Completions.

[Per-model results and methodology](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.9) · [0.8.1 fresh requests](go-fim.md#openinline-081)

</details>

<details markdown="1">
<summary>Tab changes, typing and corrections · 0.8.x</summary>

<a id="setup"></a>

The direct comparison used 0.7.1 ([`c2eae1f`](https://github.com/OpenInline/OpenInline/commit/c2eae1f6b239a73361d83281a777aa3fbab0a4d0)) and 0.8.0 ([`47c3dd8`](https://github.com/OpenInline/OpenInline/commit/47c3dd81befb4cd07690eb0aafc54e387c713cb3)). The VS Code typing and tab tests used a separate 0.8.0 package with early Rust changes (VSIX SHA-256 prefix `3a07035c2be4`). Its exact commit is unknown. The final Rust checks used [`ea621f0`](https://github.com/OpenInline/OpenInline/commit/ea621f02c9f75e29e4c85207b9c2ef51c074fdf7).

On 120 Markdown gaps, 0.7.1 and 0.8.0 returned the same edits for each stock model. The 1.5B model produced 84 usable insertions with a 26 ms median in 0.8.0. The 7B model produced 91 with a 44 ms median. We matched each gap and insertion to previously reviewed answers. Usability is a reviewer judgment, not an acceptance rate.

We used an M5 Ultra Mac Studio with 256 GB of memory, VS Code 1.148.0 and official oMLX 0.8.5. Each isolated server used one warm MLX checkpoint, one generation slot, Burst Decode off and no prompt cache. The fused Go checkpoints were the 1.5B **v0.1.0** and 7B **v0.1.0-rc1** prereleases.

Requests used the Qwen FIM template, responsive context, automatic stopping, temperature zero and limits of 128 tokens for code and 24 for Markdown. We reversed the order halfway through the 0.7.1 and 0.8.0 comparison. Each gap ran once per version. The editor measurements use instrumented copies in temporary profiles and exclude rendering. Small timing differences can vary between runs.

[Experiment details and replay instructions](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.8)

</details>
