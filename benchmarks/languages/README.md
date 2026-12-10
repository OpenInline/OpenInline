# Completion samples for four languages

Six cases per language cover short expressions, library calls and a multiline loop. Each JSON record has one `<gap>` in `source`, a reference insertion in `answer` and a separate boolean expression in `check`. Only the text before and after the gap goes into the model prompt.

| Cases | Coverage | Exact | Behavior passed |
|---|---|---:|---:|
| [TypeScript](typescript.json) | Properties, generics, map, nullish fallback | 5/6 | 6/6 |
| [Node.js JavaScript](nodejs.json) | Paths, buffers, JSON, URLs | 4/6 | 5/6 |
| [Python](python.json) | Slices, dictionaries, comprehensions, pathlib | 3/6 | 4/6 |
| [Java](java.json) | Strings, arrays, Math, generic lists | 3/6 | 5/6 |

## Run the samples

From the repository root, install the development dependencies and build OpenInline. The reference check needs Node.js 22+, Python 3 and a JDK with `java` and `javac` on the path.

```sh
npm ci --ignore-scripts
npm run build
node benchmarks/languages/check.cjs
```

To try your own server, replace the loopback API base and model ID below. Set `OPENINLINE_BENCH_KEY` if required.

```sh
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base
```

The runner uses OpenInline's Qwen prompt builder, streaming client and stopping rules. It prints one JSON record per case with the insertion, elapsed milliseconds and exact match. It never executes model output. Review alternatives before running them. The reference checker only runs the checked-in answers.

## Editor experiment

The table summarizes [one VS Code run](editor-results.json) using Qwen2.5-Coder 3B Base BF16 on stock oMLX 0.8.5, with temperature 0.1, a 128-token limit and automatic multiline stopping. All reference answers passed their checks.

The Go-only release produced no suggestions for these files. A disposable test profile expanded the provider's language and file filters to `.ts`, `.js`, `.py` and `.java`. Go definition lookup was off. The test invoked completion manually, accepted each suggestion and undid it. All 24 insertions preserved the surrounding text. The command above exercises the model and completion code outside VS Code.

After review, each inserted program was checked separately using TypeScript 5.9.3 in strict mode, Node.js 22.16, Python 3.15 or JDK 18. Exact matches include whitespace. The behavior checks allow equivalent implementations but cannot detect every unwanted edit.

- Node.js returned a Buffer instead of its byte count. Python returned a file stem instead of a filename with its extension. Both prompts leave some room for interpretation.
- The Python loop had extra indentation. Java generated invalid overloads after `Math.`.
- The Java sum passed its assertion but added an unrelated overload and a `main` method. Count it as an overlong suggestion when judging editor usefulness.

These are smoke tests. Six examples per language are too few to estimate general code quality.
