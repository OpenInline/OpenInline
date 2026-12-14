# OpenInline 0.8.x completion checks

Run `npm run build` first. Only the [live probes](#live-probes) need a model. CI runs the offline regression cases with `npm test`.

[Editor and model results](https://docs.openinline.dev/performance/reuse/) cover the 0.7.1 release and 0.8.0 preview. The primary Go and Markdown runs used the completion code at `47c3dd8`. We replayed all 5,826 captured requests, including tuning trials and controls, through the later code to check prompt hashes and resulting insertions. Rust-specific rules and Go method signatures were tested separately.

## Go correctness in 0.8.1

We compared 0.8.0 and 0.8.1 with one warm request per version per gap, alternating the order. All 512 Go insertions per checkpoint matched. The 107 graded gaps and the remaining 405 timing cases ran in separate sessions. The [v2 grader](../heldout/behavior/README.md#go-correctness-suite-v2) rescored the three revised fixtures from saved insertions. The other 104 verdicts carry over for identical answers. All 428 model and gap pairs have a verdict.

| Model | Reference matches | Passing alternatives | Misses | Correct ≤250 ms | Median | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 18 | 30 | 59 | 48 | 91.3 ms | 437.8 ms |
| Qwen2.5-Coder 7B 4-bit | 26 | 30 | 51 | 31 | 228.7 ms | 741.3 ms |
| OpenInline Go FIM 1.5B 8-bit | 26 | 29 | 52 | 55 | 81.1 ms | 177.4 ms |
| OpenInline Go FIM 7B 4-bit | 39 | 26 | 42 | 42 | 214.9 ms | 354.0 ms |

Times are for 0.8.1 on official oMLX 0.8.5. Median and P95 include all 512 gaps. The deadline counts correct answers in the graded subset. We used the fused Go FIM 1.5B v0.1.0 and 7B v0.1.0-rc1 prereleases. For 1.5B, v2 resolved three previously ungraded answers. Gap 289 passed. Gaps 382 and 475 failed their assertions.

### Original 0.7.1 and 0.8.0 timings

These are the separate runs used for the first version of the editor comparison. The insertions matched on all 512 Go gaps per checkpoint.

| Model | 0.7.1 median | 0.8.0 median | 0.8.0 P95 |
| --- | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 91 ms | 91 ms | 439 ms |
| Qwen2.5-Coder 7B 4-bit | 231 ms | 231 ms | 740 ms |
| OpenInline Go FIM 1.5B 8-bit | 81 ms | 82 ms | 179 ms |
| OpenInline Go FIM 7B 4-bit | 217 ms | 215 ms | 355 ms |

## Unwanted suggestions

```sh
node benchmarks/preview-0.8/silence.cjs
node benchmarks/preview-0.8/abstention.cjs > /tmp/openinline-prompts.jsonl
```

The first command feeds 180 deliberately unwanted continuations and 180 controls to the editor filters. Of these, 120 test copying immediately above or below the cursor in code and Markdown. Each duplicate has a distinct alternative at the same gap. The tests check the resulting text with both a single event and one character per event. These are insertion checks, not compiler tests.

The other 60 check missing facts, finished sentences and finished functions. They require a model decision. The filters alone passed through all 60 deliberately unwanted responses in this pilot. Filtering every new fact or follow-on statement would also hide useful text.

The second command emits these 60 pairs without answers. For a custom runner, split each source at `<gap>` and capture one response per ID as JSON Lines. Save string deltas in `chunks`, including an empty array for an empty response. Set `error` on failure. The scorer rejects incomplete, duplicate or failed records. It distinguishes raw silence from silence after filtering, and counts a paired reference match only when the other half stays quiet. Nonmatching controls may still be useful.

## Typing and cancellation

```sh
node benchmarks/preview-0.8/typing.cjs
```

Virtual time drives the extension's session code through matching edits, wrong guesses, backspacing and a pause after the first new character. Across 84 schedules, the default started 276 generations. The optional 8 ms handoff started 240. The final result arrived earlier in 12 schedules and later in 18, with at most 8 ms added. The separate debounce experiment waited one interval plus 8 ms after two rapid edits. It started 238 generations but delayed 38 final results. It remains a benchmark experiment.

These schedules deliberately include first chunks just after the next character. They do not predict workload frequencies or latency on a real model. CI checks request counts, cancellation and deadlines using a simulated clock. It also counts large-document scans and stream context preparations instead of timing the runner.

## Typing in VS Code

Each profile handled 48 typing sequences and 12 corrections. The delay profile used a fixed 100 ms debounce. The handoff profile enabled both reuse experiments. Every sequence started with an empty cache and stayed in one file, so cross-editor reuse applied only to the separate revisit checks. All profiles used ordinary completion caching with Go definition lookup off. Go FIM refers to the fused 1.5B v0.1.0 and 7B v0.1.0-rc1 prereleases. We timed the last provider callback, including any delay, and excluded rendering.

| Model | Profile | Requests | Waits | First text | Median | P95 | Host CPU | Host MB | Server CPU | Server GB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 0.7.1 | 86 | 0 | 50.6 | 0.52 | 75.3 | 16.1 | 158 | 124.1 | 3.22 |
|  | 0.8.0 | 86 | 0 | 50.7 | 0.56 | 74.8 | 14.4 | 161 | 121.1 | 3.23 |
|  | 8 ms handoff | 87 | 0 | 50.7 | 0.54 | 74.6 | 16.2 | 159 | 124.2 | 3.22 |
|  | 100 ms delay | 60 | 0 | 58.8 | 192.06 | 547.6 | 16.0 | 158 | 122.4 | 3.22 |
| Qwen2.5-Coder 7B 4-bit | 0.7.1 | 211 | 0 | 169.3 | 256.51 | 808.9 | 19.6 | 158 | 180.3 | 5.88 |
|  | 0.8.0 | 211 | 0 | 169.5 | 257.61 | 806.9 | 19.6 | 158 | 182.0 | 5.88 |
|  | 8 ms handoff | 206 | 50 | 169.9 | 257.81 | 809.2 | 19.2 | 158 | 182.0 | 5.88 |
|  | 100 ms delay | 60 | 0 | 150.3 | 318.65 | 885.1 | 18.4 | 150 | 127.9 | 5.88 |
| Go FIM 1.5B 8-bit | 0.7.1 | 89 | 0 | 50.9 | 0.55 | 4.3 | 12.7 | 158 | 95.8 | 3.23 |
|  | 0.8.0 | 88 | 0 | 51.2 | 0.54 | 4.8 | 11.8 | 158 | 94.9 | 3.23 |
|  | 8 ms handoff | 88 | 0 | 50.9 | 0.54 | 3.3 | 14.0 | 157 | 96.6 | 3.22 |
|  | 100 ms delay | 60 | 0 | 54.5 | 184.40 | 225.0 | 13.4 | 151 | 71.0 | 3.22 |
| Go FIM 7B 4-bit | 0.7.1 | 212 | 0 | 171.5 | 230.98 | 433.1 | 17.5 | 158 | 148.5 | 5.87 |
|  | 0.8.0 | 213 | 0 | 178.1 | 237.89 | 442.8 | 19.5 | 159 | 164.7 | 5.87 |
|  | 8 ms handoff | 206 | 54 | 179.2 | 237.73 | 447.7 | 18.1 | 157 | 158.7 | 5.87 |
|  | 100 ms delay | 60 | 0 | 163.4 | 307.15 | 392.3 | 16.1 | 148 | 97.3 | 5.87 |

Times are milliseconds. A request counts when the provider dispatches generation. Waits count handoff attempts. First text is the median across streams that reached a nonempty chunk. Host CPU is average extension host CPU time during each sequence, including driver work. Server CPU is total oMLX process CPU time during the typing run divided by 60. Peak memory is sampled process footprint at 50 ms intervals. Measurements exclude model loading. The VS Code host shares work with other built-in features, and small changes vary across runs.

Across 3,840 callbacks we cancelled 2,005 before the next edit. No cancelled callback returned text. There were no reported generation errors or timeouts. The driver checks the buffer after each edit. The benchmark uses internal provider calls in temporary instrumented copies of the VSIX. The separate packaged editor test covers Tab and Undo.

The last insertion matched between versions on all 240 sequences with default settings. Enabling handoff preserved every final insertion too. A fixed delay changed 33 final insertions because it often generated a fresh answer after the last edit instead of reusing earlier text. We compared insertion hashes without grading the typing sequences for correctness.

We also timed a single keystroke about 4 ms before the previously measured first text at 36 stock 1.5B gaps. We tried both a matching character and a deliberate mismatch at each gap. Handoff waited 57 times and reduced the request count from 144 to 142. The two saved requests were on matches. Median time after the edit went from 104 to 106 ms. All 72 final insertions matched. This deliberately narrow timing test supports keeping handoff optional.

## Replaying historical streams

Pass an unpacked 0.7.1 extension directory containing `out/` and a local capture directory. These commands print aggregate measurements. The original recordings and model text are not included in the repository.

```sh
node benchmarks/preview-0.8/replay.cjs "$BASELINE" "$GO_CAPTURE"
node benchmarks/preview-0.8/replay.cjs "$BASELINE" "$MARKDOWN_CAPTURE" markdown
```

Go captures pair `heldout.json` (ID, file, left, right, answer) and `predictions.jsonl` (ID, prompt bytes and timestamped text chunks). Markdown pairs `prompts.json` (ID and source) and `results.jsonl` (ID and text chunks). Use lowercase `id`. Each stream ends where the original client stopped. Replay cannot recover later tokens.

Default filtering matched the released package on 1,408 Go and 1,134 Markdown streams. These include repeated gaps across configurations. The table shows gains and losses against the trimmed Go reference text. This compares stopping decisions on fixed streams. The [behavioral suite](../heldout/behavior/README.md) is still the measure of Go correctness.

| Capture | Streams | Adaptive gains / losses | Adaptive only after return | Single line gains / losses |
| --- | ---: | ---: | ---: | ---: |
| oMLX | 512 | 13 / 0 | 6 / 0 | 32 / 28 |
| llama.cpp | 512 | 14 / 0 | 7 / 0 | 34 / 28 |
| llama.cpp multiline stress | 384 | 6 / 21 | 0 / 0 | 7 / 73 |

The narrower experiment uses adaptive stopping only when the current Go line starts with `return`. Across the captures, it ended earlier on 20 streams. The time between recorded chunks is an opportunity to stop sooner, not measured end-to-end savings.

A separate context experiment selected compact windows for likely expressions and kept responsive windows for other gaps. It shortened 85 of the 512 prompts and reduced total prompt bytes by 5.2%. The stress set had 146 shorter prompts and 12.2% fewer bytes. A changed prompt requires fresh generation to evaluate accuracy and latency. Neither experiment changes the extension defaults.

## Live tuning results

We regenerated the 85 changed prompts, the 41 Go gaps on lines beginning with `return`, and all 107 graded gaps with a 32-token cap. The first two columns of experiments affect just 10 and 9 graded cases respectively. Other answers carry over from the same model’s default run.

| Model | Default passes / 107 | Shorter context | Adaptive only after return | 32-token cap |
| --- | ---: | ---: | ---: | ---: |
| Qwen2.5-Coder 1.5B 8-bit | 48 | 46 | 49 | 46 |
| Qwen2.5-Coder 7B 4-bit | 56 | 56 | 57 | 51 |
| Go FIM 1.5B 8-bit v0.1.0 | 55 | 54 | 55 | 54 |
| Go FIM 7B 4-bit v0.1.0-rc1 | 65 | 65 | 65 | 63 |

This table uses the 0.8.0 tuning captures rescored with v2. The three revised fixtures changed only the fused 1.5B results.

Shorter context reduced median latency on the 85 affected stock 7B prompts from 197 to 147 ms. On stock 1.5B, the median fell from 73 to 60 ms, but p95 rose from 225 to 427 ms. The 32-token cap reduced p95 on the 107 stock 7B cases from 529 to 365 ms at the cost of five passes.

Return-only stopping raised both stock scores by one. Neither fused model changed any of its 41 edits. Replaying ordinary `adaptive` stopping on the full stock streams gave 49 and 58 passes respectively. Use the existing per-language setting to try it. We kept automatic stopping as the default given the multiline losses in the stress set.

## When the model should stay silent

Each row has 20 prompts asking for silence and 20 paired requests for text. Both stock models offered text on every paired request. Raw silence counts empty or whitespace-only streams. Editor silence also includes answers removed by filtering.

| Scenario | 1.5B raw | 1.5B editor | 7B raw | 7B editor |
| --- | ---: | ---: | ---: | ---: |
| Missing fact in Markdown | 4 | 16 | 0 | 0 |
| Finished Markdown sentence | 20 | 20 | 20 | 20 |
| Completed Go function | 0 | 0 | 17 | 17 |

The missing-fact prompts explicitly asked for a blank when the source lacked a value. Both models matched 18 of 20 references when a value was provided. A Markdown suggestion can still contain a placeholder or an invented value. Check names, dates and amounts before accepting a suggestion.

## Rust

```sh
node benchmarks/preview-0.8/rust.cjs
```

This optional command needs a Rust compiler supporting edition 2024. It compiles only the checked-in synthetic programs. Each of 39 gaps has a reference, a valid alternative and a compiling wrong answer. Assertions must accept both correct versions and reject the wrong one. Do not substitute generated code into this native runner.

The Node tests stream each correct insertion through both generic and Rust rules, one character at a time. A separate editor check enables Rust explicitly, accepts the suggestion before an existing `)?` and undoes the edit.

| Stock Qwen2.5-Coder | Generic passes / 39 | Rust passes / 39 | Newly passing cases |
| --- | ---: | ---: | --- |
| 1.5B 8-bit | 24 | 27 | Map lookup, tuple exchange, nonempty string |
| 7B 4-bit | 22 | 26 | Generic maximum, borrowed substring, map lookup, nested call |

Every passing generic answer still passed with Rust enabled. The small development set includes cases used to refine the stopping rules. These numbers describe these fixtures only.

## Live probes

Use a warmed local Qwen FIM model on a loopback server that needs no credentials. The runner sends only synthetic cases and stops on request failure. It prints JSON Lines containing generated text. Keep the captures outside the repository.

```sh
base=http://127.0.0.1:8000/v1
model=Qwen2.5-Coder-1.5B-8bit
output=$(mktemp -d)
for suite in selectors abstention generic rust; do
  node benchmarks/preview-0.8/live.cjs "$suite" "$base" "$model" > "$output/$suite.jsonl" || break
done
node benchmarks/preview-0.8/abstention.cjs "$output/abstention.jsonl"
```

- **Selectors** rotates three prompts at each of 24 Go gaps. A type declaration supplies the requested field in half of the cases. Extra method signatures supply the requested method in the other half. The field tasks get unrelated methods to test distraction. This measures exact matches on constructed prompts, independent of editor lookup.
- **Abstention** sends 120 requests for the paired cases above.
- **Generic and Rust** send the same 39 prompts twice, once per rule set. The runner collects text only. For the published comparison, we reviewed the outputs, parsed the completed files and ran their assertions in bounded WASI instances with no mounted directories. Empty, rejected, invalid and failing answers received no credit. These development fixtures helped tune the rules.
