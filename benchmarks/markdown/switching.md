# Switching between Go and Markdown in OpenInline

On our M5 Ultra Mac Studio, oMLX kept [Qwen2.5-Coder 1.5B 8-bit and 7B 4-bit](qwen7.md) loaded together. Each model loaded once per server session. The first completion paid the loading cost. Later switches took about as long as moving between files of the same language.

## Repeated file changes

The two main runs used the default warm-up setting (off). We opened Go first in one run and Markdown first in the other. Each row covers 64 requests on 32 distinct gaps, repeated in both orders. Provider time includes the completion request and filtering. Tab time starts just before VS Code shows the document and ends when the provider returns. It excludes reading the document from disk and rendering ghost text.

| From → to | Provider median | Provider p95 | Tab median | Tab p95 | Suggestions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Markdown → Go | 157 ms | 298 ms | 173 ms | 317 ms | 64/64 |
| Go → Go | 152 ms | 298 ms | 164 ms | 308 ms | 64/64 |
| Go → Markdown | 80 ms | 142 ms | 96 ms | 157 ms | 60/64 |
| Markdown → Markdown | 79 ms | 137 ms | 89 ms | 151 ms | 60/64 |

For each prompt and run, subtract the same-language timing from the cross-language timing. The median paired difference was −0.13 ms for Go and +1.75 ms for Markdown. Including tab activation, the paired differences were +2 ms and +2.5 ms. Differences between the columns’ separate medians can be larger. Empty results count in timings.

## Memory

| Stage | oMLX process footprint |
| --- | ---: |
| Server before the first model | 0.26 GB |
| Go loaded alone | 2.32 GB |
| Markdown loaded alone | 4.96 GB |
| Both loaded, switching between files | 6.76 GB median |
| Highest sample in the two main runs | 7.73 GB |
| Both idle just after the run | 6.73 GB |

We sampled macOS physical footprint roughly every 25 ms in decimal GB. These are process-level measurements on an M5 Ultra Mac Studio with 256 GB. They exclude VS Code, the OS and other processes. The test used one request slot, ordinary decoding and no paged cache. Larger contexts, caching and concurrent work can raise memory use. A server with a smaller model budget may evict one model, making the next switch slower.

## How we tested

We used VS Code 1.148.0 in temporary profiles, the local OpenInline preview build and isolated oMLX 0.8.5 servers. The published MLX Community base checkpoints used the same endpoint, Qwen template and responsive context. We used temperature zero, 128 tokens for Go, 24 for Markdown and a 1,500 ms generation timeout.

The harness showed saved files, set the cursor and invoked the automatic provider through a test hook in a temporary copy of the packaged extension. It recorded outgoing model IDs, token limits and prompt lengths. Each provider call was fresh. No Go language server or other completion provider was installed. Test documents came from the [Go held-out suite](../heldout/reconstruct.py) and [English Markdown set](README.md). We concatenated the short cases, passages and holdout in that order, then shuffled each language separately with Python’s `random.Random(4107).shuffle`. In each language the first two gaps tested cold start and first return. We used the next 32 gaps for the main comparison and the first four of those for the shorter warm-up runs. Both conditions used the same gaps. No suggestion quality judgments were made.

[Timing records](switching.tsv) include the provider duration in milliseconds (`ms`), time before invoking it (`pre`), total elapsed time (`total`), prompt length (`prompt`) and suggestion length (`chars`). The first two calls in each session used unloaded models. Files may already have been in the macOS filesystem cache. The next two calls checked the first return to each model. The main table uses only the remaining matched trials in go1 and md1.

## First use and optional warm-up

We launched six fresh server sessions, testing each condition once in each opening order. Each range covers two observations with the same first prompt per language. These illustrate startup behavior and are too few to estimate tail latency.

| Condition | Go provider | Markdown provider | Go including tab and wait | Markdown including tab and wait |
| --- | ---: | ---: | ---: | ---: |
| Warm-up off | 873–977 ms | 771–872 ms | 916–995 ms | 830–927 ms |
| Wait for warm-up | 257–265 ms | 65–74 ms | 951–999 ms | 892–938 ms |
| Type immediately with warm-up on | 867–995 ms | 804–869 ms | 906–1,013 ms | 864–915 ms |

The two runs ending in `warm` waited for the status bar to finish warming. Those ending in `warmnow` requested a suggestion immediately. Each enabled session sent one synthetic warm-up per model. When typing immediately, a completion could reach the server before its warm-up. Neither model loaded twice. Warm-up is useful if you spend time reading before typing.

All 344 provider calls used the expected model and token limit. There were no timeouts or errors. The [per-session memory measurements](switching-memory.tsv) summarize each server process in decimal GB.
