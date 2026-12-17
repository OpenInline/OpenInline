# Go editing scenarios

Start a new file and build a small program in four steps. Each of the ten programs has three completion opportunities and a final blank line where silence is preferable. The scenarios cover logs, CSV, JSON, paths, invoices, HTTP handlers, deduplication, dates, hashing and query parameters.

## Offline controls

From the repository root, run the following after installing the development dependencies.

```sh
npm run build
node benchmarks/editing/replay.cjs
node benchmarks/editing/check.cjs
npm run package
OPENINLINE_EDITING=1 node test/editor/run.cjs
```

The replay checks the goal prompt and local filters. The Go check builds only the reviewed reference programs and runs 21 input/output checks without downloading dependencies. The optional VS Code pass advances through reference edits in an isolated profile with a mock server. It checks the final source and verifies that finishing the file does not dispatch a new request. These controls test the harness and extension. They cannot measure a model’s quality.

## Compare models and goals

Keep the cases, server, typing pauses and extension build fixed. Run the same model once with no goal and once with the case’s goal. Counterbalance the order across repetitions. Keep each run separate. For one run, capture one JSON line per step from `cases.cjs` with its `id` and `chunks` (an array of raw text deltas, empty for a skipped request). Replay with `node benchmarks/editing/replay.cjs capture.jsonl`. Review the displayed insertion in context. A different implementation can be useful.

For decision scoring, use `node benchmarks/editing/score.cjs decisions.jsonl`. Each line includes the step `id`, displayed `text`, whether a model request was made (`requested`), and counts of characters actually `accepted` and still `retained` after edits. Count UTF-16 units. Label nonempty offers with boolean `invalid` and `unsupported` flags for broken syntax and claims or identifiers without evidence. Supply `ms` from starting the request to the first usable editor offer when measured. Keep failed requests separate and investigate before scoring.

Dismissed characters include rejected tails. Revised characters are accepted characters subsequently replaced. Requests without retained characters count toward unused work. Offers per 100 typed characters estimates typing from reference length minus retained text. Use it only for sessions that converge on the reference. Correct silence counts the final blank line only. Do not infer human acceptance from an exact match, execute arbitrary completions or count saved replays as fresh inference.
