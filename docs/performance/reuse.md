# OpenInline 0.8.x benchmarks

**The biggest improvement came from returning to an unchanged file.** Enable `openInline.crossEditorCache` if you often switch files to check a detail before accepting a suggestion. Keep the default settings if most of your work stays in one editor.

## Returning to a file

We requested a Go completion, switched to a second editor, then returned to the same cursor. Each model saw 12 different gaps. The table shows the median time for the second request in VS Code.

| Model | 0.7.1 | 0.8.0 | 0.8.0 with cross-editor reuse |
| --- | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 81.8 ms | 80.7 ms | 0.35 ms |
| Qwen2.5-Coder 7B 4-bit | 217.0 ms | 218.3 ms | 0.48 ms |
| OpenInline Go FIM 1.5B 8-bit | 81.7 ms | 81.7 ms | 0.48 ms |
| OpenInline Go FIM 7B 4-bit | 216.2 ms | 197.3 ms | 0.47 ms |

The cache returned the original insertion on **48 of 48 revisits** without a second server request. These were deliberately favorable conditions. The first suggestion had finished, both files stayed open, and we returned within 15 seconds. OpenInline rechecked the file before reuse. A changed document, an expired entry or a suggestion that used another file’s declarations can require a new request. [How reuse works](index.md#context-and-reuse)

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

The optional handoff gave a pending stream up to 8 ms to catch up. It rarely helped at this typing speed. A 100 ms delay cut the number of requests on 7B by 72%, but the last request started later. **Leave the delay at zero for the quickest response.** If request volume matters more, try a [language-specific delay](../configuration/index.md#tune-generation-by-language).

Including both fused Go models, we cancelled 2,005 of 3,840 callbacks before the next edit. None returned text after cancellation. The two versions produced identical final edits on all 240 default sequences. [Full typing, CPU and memory results](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.8#typing-in-vs-code)

## Fresh requests

**OpenInline Go FIM 1.5B 8-bit returned 55 correct answers within 250 ms**, the most of the four models. The fused 7B model led overall with 65 correct answers.

We timed 512 Go gaps per checkpoint outside VS Code with reuse and definition lookup off. The same 107 gaps count toward correctness. Both timing columns and the 250 ms deadline below use 0.8.1.

| Model | Median | P95 | Correct / 107 | Correct ≤250 ms |
| --- | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 91.3 ms | 437.8 ms | 48 | 48 |
| Qwen2.5-Coder 7B 4-bit | 228.7 ms | 741.3 ms | 56 | 31 |
| OpenInline Go FIM 1.5B 8-bit | 81.1 ms | 177.4 ms | 55 | 55 |
| OpenInline Go FIM 7B 4-bit | 214.9 ms | 354.0 ms | 65 | 42 |

Every insertion matched 0.8.0. The [v2 Go tests](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/heldout/behavior#go-correctness-suite-v2) restored missing names in three fixtures. That let us grade three more 1.5B Go FIM answers. One passed and two failed. The [earlier Go FIM comparison](go-fim.md) used v1 in a separate run.

On 120 Markdown gaps, 0.7.1 and 0.8.0 returned the same edits for each stock model. The 1.5B model produced 84 usable insertions with a 26 ms median in 0.8.0. The 7B model produced 91 with a 44 ms median. We matched each gap and insertion to previously reviewed answers. Usability is a reviewer judgment, not an acceptance rate.

## Go method signatures

The model can see a struct’s fields in a type excerpt. If the code calls a method defined farther down the file, the name can be missing. We tested [Go Method Signatures](../configuration/index.md#go-context-across-files) with 12 method calls and 12 field selections per checkpoint.

| Model | Methods, type only | Methods, with signatures | Fields, type only | Fields, with signatures |
| --- | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 0 | 6 | 9 | 10 |
| Qwen2.5-Coder 7B 4-bit | 0 | 4 | 10 | 10 |
| OpenInline Go FIM 1.5B 8-bit | 0 | 8 | 8 | 10 |
| OpenInline Go FIM 7B 4-bit | 0 | 5 | 7 | 8 |

These are exact matches on synthetic prompts. We deliberately chose names that were hard to guess and provided two methods to choose from. The field prompts received unrelated methods. All four models missed every target without the sibling declaration. Real projects can have many more methods, and the option adds prompt text.

## Rust

On 39 [Rust development cases](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.8#rust), the 1.5B model passed 27 assertions with Rust rules compared with 24 using generic rules. The 7B model went from 22 to 26. The improvements included finishing a multiline expression and preserving the `)?` already present after a nested call. These synthetic cases helped us tune the rules. [Enable Rust for saved files](../configuration/index.md#languages-and-file-types).

## Setup

We used an M5 Ultra Mac Studio with 256 GB of memory, VS Code 1.148.0 and official oMLX 0.8.5. Each isolated server used one warm MLX checkpoint, one generation slot, Burst Decode off and no prompt cache. The fused Go checkpoints were the 1.5B **v0.1.0** and 7B **v0.1.0-rc1** prereleases.

Requests used the Qwen FIM template, responsive context, automatic stopping, temperature zero and limits of 128 tokens for code and 24 for Markdown. We reversed the order halfway through the 0.7.1 and 0.8.0 comparison. For the 0.8.1 Go comparison, we alternated the order on consecutive gaps. Each gap ran once per version. The editor measurements use instrumented copies in temporary profiles and exclude rendering. Small timing differences can vary between runs.

[Experiment details and replay instructions](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/preview-0.8)
