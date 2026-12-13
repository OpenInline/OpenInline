# Offline completion checks

Run `npm run build` first. The checks use local fixtures. No server, model download or API key is needed. `npm test` runs the regression cases as part of the existing CI jobs.

## Unwanted suggestions

```sh
node benchmarks/preview-0.8/silence.cjs
node benchmarks/preview-0.8/abstention.cjs > /tmp/openinline-prompts.jsonl
```

The first command feeds 180 deliberately unwanted continuations and 180 controls to the editor filters. Of these, 120 test copying immediately above or below the cursor in code and Markdown. Each duplicate has a distinct alternative at the same gap. The tests check the resulting text with both a single event and one character per event. These are insertion checks, not compiler tests.

The other 60 check missing facts, finished sentences and finished functions. They require a model decision. The filters alone passed through all 60 deliberately unwanted responses in this pilot. Filtering every new fact or follow-on statement would also hide useful text.

The second command emits only these 60 pairs of prompts, without answers. A future inference runner should split each source at `<gap>` and capture one successful response per ID as JSON Lines. Store the raw string deltas in `chunks`, including an empty array for an empty response. Mark failed requests with `error`. To grade a capture, run `node benchmarks/preview-0.8/abstention.cjs /path/to/capture.jsonl`. The scorer rejects incomplete, duplicate or failed records. It distinguishes raw silence from silence after filtering, and counts a paired reference match only when the other half stays quiet. Nonmatching controls may still be useful.

## Typing and cancellation

```sh
node benchmarks/preview-0.8/typing.cjs
```

Virtual time drives the extension's session code through matching edits, wrong guesses, backspacing and a pause after the first new character. Across 84 schedules, the default started 276 generations. The optional 8 ms handoff started 240. The final result arrived earlier in 12 schedules and later in 18, with at most 8 ms added. The separate debounce experiment waited one interval plus 8 ms after two rapid edits. It started 238 generations but delayed 38 final results. It remains a benchmark experiment.

These schedules deliberately include first chunks just after the next character. They do not predict workload frequencies or latency on a real model. CI checks request counts, cancellation and deadlines using a simulated clock. It also counts large-document scans and stream context preparations instead of timing the runner.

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

## Rust

```sh
node benchmarks/preview-0.8/rust.cjs
```

This optional command needs a Rust compiler supporting edition 2024. It compiles only the checked-in synthetic programs. Each of 39 gaps has a reference, a valid alternative and a compiling wrong answer. Assertions must accept both correct versions and reject the wrong one. Do not substitute generated code into this native runner.

The regular Node tests check that generic stopping preserves the correct insertions. This provides a baseline for future model tests. It does not enable Rust or add Rust-specific rules.
