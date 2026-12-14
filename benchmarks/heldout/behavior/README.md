# Go completion quality on 512 repository gaps

We graded the text OpenInline would insert for each of the original 512 gaps. We kept the recorded Qwen2.5-Coder 14B 4-bit suggestions and replayed the same prompts with 1.5B 8-bit and 7B 4-bit on oMLX. All three used greedy decoding and a three-second request deadline. A different implementation earns credit when it passes the available assertions.

## Go correctness suite v2

Use v2 for new comparisons. It keeps the same 107 gaps, source hashes, assertions and scoring rules as v1. Three isolated tests now expose identifiers that already exist in the original packages. The [revised fixtures](correctness_v2.py) pin the three changed checks separately. The [v1 manifest](correctness-v1.json) remains the source of gap IDs and controls.

| Gap | Additional context | What the test requires |
| --- | --- | --- |
| 289 | The identifier behind the field name | The error identifies the missing field. |
| 382 | The eviction cache and its recording method | Adding a pod must invalidate its eviction cache entry. Recording an eviction alone fails. |
| 475 | The original viewport height | The thumb position accounts for both the thumb size and the scrollable range. |

The [0.8.1 comparison](../../preview-0.8/README.md#go-correctness-in-081) uses v2. The original results below use v1. An unresolved answer still prevents either suite from reporting a complete score.

## Frozen Go correctness suite v1

See the [eight-checkpoint Go comparison](model-comparison.md) for Qwen2.5-Coder, Qwen3.5 Base, Mellum and Seed-Coder results on this suite.

OpenInline times every one of the 512 gaps. Only the 107 IDs in the [v1 manifest](correctness-v1.json) contribute to the correctness score. Each manifest entry pins the text on both sides of the cursor, the removed span and the case-specific assertions and test names. For admission, the grader accepted the original insertion and a separately written alternative and rejected a compilable counterexample. For upstream tests, merely reaching the edited statement was insufficient.

The preliminary cohort had 108 gaps. In gap 446, four upstream tests still passed when the worker reported zero fetched items. The gap remains in the performance run. Changes to the scored IDs or their behavioral requirements belong in a new suite version.

| Qwen2.5-Coder | Reference matches | Passing alternatives | Correct on 107 | Suggestions on 512 | Median first text | Median completion | p95 completion |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1.5B 8-bit | 18 | 30 | 48/107 (45%) | 509 | 50.1 ms | 157.9 ms | 454.3 ms |
| 7B 4-bit | 26 | 30 | 56/107 (52%) | 506 | 161.6 ms | 272.5 ms | 663.6 ms |
| 14B 4-bit | 18 | 45 | 63/107 (59%) | 509 | 319.5 ms | 456.6 ms | 1021.9 ms |

A success is a reference match, a Go-token-equivalent insertion or an alternative that passes the behavioral checks. A syntax error, a package build error, a failed assertion or no suggestion is a miss. An ungraded insertion or a request error makes the score incomplete. The runner reports the affected IDs and withholds the numerator. The denominator stays fixed.

### Audit of the five unresolved suggestions

| Gap | Model | Result on the repaired fixture |
|---|---|---|
| 259 | 7B | Failed. Shutdown waited forever on an empty, open work channel. The test checks both an idle channel and a pending sender under Go's synchronization test scheduler. |
| 290 | 1.5B and 7B | Both failed. The last page contained zero results even though the API reported a positive total and HTTP success. Both suggestions indexed the nonexistent last result. |
| 315 | 1.5B | Passed the error-propagation check. Restoring the in-scope path variable let the fixture verify the nil result and wrapped cause. The suggestion described the wrong operation in its error message. |
| 345 | 1.5B | Failed. The larger fixture exercises successful validation as well as the error path. The added checks rejected a valid configuration. |

The full-package check at gap 476 also changed all three scores. Each suggestion replaced the only call to `slices.Index` with a working loop, leaving an unused `slices` import. The Go compiler rejected the edited file. This benchmark grades the insertion as returned, before an editor runs import cleanup.

The pending-sender check at gap 259 also caught a previously accepted 14B suggestion. Checking the length of an unbuffered channel misses a sender that is already waiting.

## Grading history

The second pass graded 19 of the 89 unresolved 14B suggestions. Six passed, including UTF-16 decoding and a differently worded validation error. Thirteen failed, including a missing pagination offset and a stale endpoint after unsuccessful selection. Two of the 19 gaps already had tests that could not grade the 14B insertion, so the shared set grew by 17. On those 19 targeted gaps, 1.5B and 14B each recorded six reference matches or passing alternatives, and 7B recorded seven.

The third pass resolved 19 of the remaining 70 alternatives. Nine passed and ten failed. On the same 19 gaps, 1.5B had seven confirmed successes, 7B had eight and 14B had nine. The tests accepted a different YAML slice allocation that preserved child order. They caught a signer that repeated an HTTP header in its signature and a configuration reader that added a newline to imported text.

Before the v1 admission audit, across three passes, 43 of the original 186 alternatives passed behavioral checks, 28 failed them, 57 failed compilation and seven had identical Go tokens. The [51 unresolved gaps](unverified.tsv) have one primary blocker each. Nineteen need integration fixtures, 13 lack a clear behavior requirement, 11 need a buildable package or dependency fixture and eight need deterministic lifecycle or timing tests. A passing test covers the behavior asserted. For example, the HTTP Accept test checks the existing function, but does not grade the usefulness of an extra helper the insertion added. A successful build alone earns no correctness credit. An incomplete suggestion can still help a developer even when inserting it leaves invalid syntax.

## What the tests cover

- [Function fixtures](cases.py) exercise 53 gaps. The original implementation must pass. Each fixture also has a known incorrect insertion that fails an assertion.
- [Branch fixtures](regions.py) exercise typed expressions and branches with positive and negative controls. A candidate must compile in the full pinned package before a branch result counts.
- [Upstream tests](package-tests.tsv) reached statements at 26 gaps. For each retained test, the original passed and inserting a sentinel panic at the overlapping statement caused the expected panic. Each model was checked against the same named tests. Reaching a statement establishes coverage, but the assertions may miss some behavior differences.
- [Additional Go tests](contracts) use the pinned project dependencies, including multipart encoding, Makefile parsing and request signing. Each test must pass on the original insertion and reject a [compilable counterexample](contract_controls.py) at the gap. Most run in the source package. The YAML test compiles the original encoder file with its real YAML dependency because the full package depends on native APIs.
- Package checks use the [pinned source manifest](pins.tsv). An insertion gets a build failure only if the original builds, the active package includes the file and the compiler identifies an error in the edited file. The grader uses WASI for executable tests and can also compile on Apple Silicon macOS. Dependencies, build tags, platform requirements and test timeouts can limit coverage.

The executable groups overlap. The [512 per-gap verdicts](results.tsv) include the original 14B grade, the first- and second-pass grades and membership in both the preliminary cohort and the frozen v1 suite. Filter `first_pass_14b` to `unverified` to audit the 89 alternatives reviewed in the second pass, or filter `second_pass_14b` to audit the 70 in the third pass. The token comparison ignores ordinary comments and formatting while retaining semicolons and Go directives. It is reported separately from executed tests.

## Replay

Follow the [512-case setup](../../README.md#reproduce-the-512-cases) and the [functional grader setup](../../go-functional/README.md) for the Python environment and Go toolchain. Set the following variables in the shell running the benchmark. Choose a scratch directory with room for the pinned sources, dependencies and Go build cache.

~~~sh
export OPENINLINE_BENCH_PYTHON="$D/venv/bin/python"
export GOCACHE="$D/go-build-cache"
"$OPENINLINE_BENCH_PYTHON" benchmarks/heldout/behavior/prepare.py "$D/go-packages" --warm
export OPENINLINE_GO_PACKAGES="$D/go-packages/index.json"
~~~

Append `--behavior` to the held-out runner command. The package index enables offline compiler and package checks. Without it the grader still runs the isolated function fixtures and the Go-token check. Package tests run inside Wasmtime with bounded resources. The comparison above used the three-second model replay deadline. The historical 512-case runner defaults to a shorter deadline.

For either frozen suite, use Go 1.25 or newer for `testing/synctest` (this comparison used Go 1.27.5). From the repository root, set `DATA` to the downloaded dataset directory and use the package index and interpreter prepared above.

~~~sh
"$DATA/venv/bin/python" benchmarks/heldout/reconstruct.py "$DATA" > "$D/go-gaps.json"
"$OPENINLINE_BENCH_PYTHON" benchmarks/heldout/behavior/validate_v2.py < "$D/go-gaps.json"
node benchmarks/heldout/run.cjs http://127.0.0.1:8000/v1 "$MODEL_ID" --correctness-v2 < "$D/go-gaps.json" > "$D/go-result.json"
node -p 'JSON.stringify(require(process.argv[1]).correctnessV2)' "$D/go-result.json"
~~~

Validate the controls once per environment. Both versions use greedy decoding and a three-second deadline. The runner records all 512 timings and grades the 107 selected cases after inference. Add `--behavior` to also check the remaining gaps. The unflagged runner keeps its historical decoding and timeout settings.

For historical runs, use `validate_v1.py`, `--correctness-v1` and the `correctnessV1` result field. When grading saved insertions directly, pass `--frozen-v2` or `--frozen-v1` to [grade.py](grade.py). Supply all 512 source rows with the recorded insertion in `text` and any request failure in `error`. Keep cached verdicts separate by suite version.
