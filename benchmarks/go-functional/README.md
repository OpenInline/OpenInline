# Go completion correctness

See the [Qwen2.5-Coder results](results.md) for a comparison of the 1.5B, 7B and 14B checkpoints. Use the functional suite to compare working insertions. Use the [repository replay](../heldout/) to measure speed and how well suggestions fit real files. Report the two sets separately.

The functional suite selects one executable statement from each of the 164 Go tasks in [HumanEval-X](https://github.com/THUDM/CodeGeeX/tree/2838420b7b4492cf3d16bce5320e26e65960c9e2/codegeex/benchmark/humaneval-x). The model sees the task comment and code on both sides of the gap. The held-out unit tests stay in the grader. The grader fixes random seeds for repeatability. Selection is deterministic and independent of model outputs.

Before scoring models, the grader checks that the original solution passes and that inserting a panic at the chosen gap fails a test. An invalid reference or an unexecuted gap excludes the case for every model. Go/95 is always excluded because its reference result depends on map iteration order. Each eligible nonempty insertion is compiled as part of the complete Go file and runs against the same upstream tests. Report passes over all eligible requests, including empty suggestions in the denominator. Show build failures, test failures, timeouts and inconclusive runs separately. A pass establishes agreement on these test inputs. Familiarity with this public corpus and the short, algorithmic functions limit what the result says about everyday editing.

## Run locally

Requirements include Go 1.24 or newer, Python with the pinned Wasmtime package, Node.js, and the built extension. Download the dataset and Go test dependencies once. Grading uses the local Go toolchain with network dependency resolution disabled. The generated test programs run in WebAssembly with memory and instruction limits and no host directories, network or credentials.

Run from the extension root. Put benchmark artifacts outside the repository.

```sh
B=benchmarks/go-functional
D="$(mktemp -d)"
python3 -m venv "$D/venv"
PY="$D/venv/bin/python"
"$PY" -m pip install -r "$B/requirements.txt"
(cd "$B" && go mod download)
curl -fL https://raw.githubusercontent.com/THUDM/CodeGeeX/2838420b7b4492cf3d16bce5320e26e65960c9e2/codegeex/benchmark/humaneval-x/go/data/humaneval_go.jsonl.gz -o "$D/go.jsonl.gz"
"$PY" "$B/test_grading.py"
"$PY" "$B/grade.py" "$D/go.jsonl.gz" --validate --output "$D/controls.json"
"$PY" "$B/suite.py" "$D/go.jsonl.gz" > "$D/gaps.json"
node "$B/run.cjs" http://127.0.0.1:8000/v1 "$MODEL_ID" < "$D/gaps.json" > "$D/predictions.jsonl"
"$PY" "$B/grade.py" "$D/go.jsonl.gz" --controls "$D/controls.json" --predictions "$D/predictions.jsonl" --output "$D/scores.json"
```

Use the same control file for all models in a comparison. The replay uses the Qwen FIM template, responsive context, automatic stopping, greedy decoding, a 128-token limit and a three-second deadline. Predictions contain generated source. Share the scores, which omit source, and keep the predictions local.

## Grade the 512 repository gaps

The [512-gap comparison and replay instructions](../heldout/behavior/README.md) cover isolated functions, typed branches, upstream package tests and compiler checks. The held-out runner grades after inference so these checks do not affect recorded latency.
