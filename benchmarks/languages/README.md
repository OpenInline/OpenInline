# Additional language tests

Each case has one `<gap>` in `source`, a reference insertion in `answer` and a separate assertion in `check`. Only the code around the gap goes into the prompt.

The [expanded set](expanded.json) adds 48 cases covering generics, standard library calls, Unicode, nested blocks and other common edits. The checker validates 21 reference programs per language.

## OpenInline 0.2.0

These tests used [Qwen2.5-Coder 3B Base under the Qwen Research license](https://docs.openinline.dev/models/#model-licenses). With language-specific rules, each configuration passed **75 of 84 assertions**. Of 21 cases per language, 19 passed for TypeScript, 19 for Node.js, 17 for Python and 20 for Java. This small development set checks common editing patterns. It cannot predict acceptance rates on a project.

| Qwen2.5-Coder 3B Base | Go rules | Generic rules | Language-specific rules | Exact with language rules |
|---|---:|---:|---:|---:|
| llama.cpp Q8_0 | 74 | 74 | 75 | 64 |
| oMLX 8-bit | 72 | 72 | 75 | 63 |
| oMLX BF16 | 72 | 72 | 75 | 65 |

We used the [public checkpoints and server builds](../README.md) with automatic stopping and no speculative decoding. Each set of rules processed the same stream independently. The [case results](preview.tsv) distinguish exact references, other passing answers, failed checks and invalid syntax. We checked the references, reviewed non-exact suggestions before testing and counted syntax errors as failures.

One regression case starts with `",".<gap>(values)`. When the model supplied a nested call, earlier rules could leave two argument lists in the file. OpenInline now keeps the argument list already in the editor. All three runs inserted `join`. Some other suggestions still chose a plausible but incorrect API, such as `get` instead of `getAll` for repeated query parameters.

## Earlier results

We compared three ways of processing the same model response for each case. The table counts completed programs that passed their assertion.

| Cases | Go rules | Generic rules | Language-specific rules |
|---|---:|---:|---:|
| [TypeScript](typescript.json) | 6/6 | 6/6 | 6/6 |
| [Node.js JavaScript](nodejs.json) | 5/6 | 5/6 | 5/6 |
| [Python](python.json) | 4/6 | 4/6 | 5/6 |
| [Java](java.json) | 5/6 | 6/6 | 6/6 |
| Original set | 20/24 | 21/24 | 22/24 |
| [Additional cases](holdout.json) | 8/12 | 8/12 | 9/12 |

The generic rules stopped a Java suggestion before it added unrelated methods. Python indentation handling fixed two loops. Exact matches, including whitespace, rose from 15 to 18 on the original set and stayed at 5 on the additional set. See the [insertions and scores](comparison.json).

Two original suggestions still chose the wrong API, `Buffer.from` for a byte count and `Path.stem` for a filename with its extension. Three additional examples asked for whitespace trimming in functions named `clean`. The model also changed case or removed characters. We used these cases to refine method-chain handling and strengthen the assertions. Both sets are small development tests.

We used Qwen2.5-Coder 3B Base BF16 on oMLX 0.8.5 with temperature 0.1, 128 tokens and automatic multiline stopping. Each rule stopped independently on the same stream. We reviewed the generated programs before checking them with strict TypeScript 5.9, Node.js 22, Python 3.15 and JDK 18. The [earlier editor run](editor-results.json) used Go rules with expanded file filters.

In a separate VS Code run with the packaged extension and additional languages enabled, all 24 original suggestions could be accepted and undone without changing surrounding code. The model used a different, correct Java loop that matched the reference, bringing exact matches to 19/24 in that run.

## Run the samples

From the repository root, use Node.js 22+, Python 3 and a JDK with `java` and `javac` on the path.

```sh
npm ci --ignore-scripts
npm run build
node benchmarks/languages/check.cjs
```

The checker runs only the reference answers. To collect suggestions, substitute your loopback API base and model ID below. Set `OPENINLINE_BENCH_KEY` if required.

```sh
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare --extra
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare --expanded
```

Omit `--compare` to run only the language-specific rules. The runner prints JSON records with insertions, exact matches and elapsed time. It never executes generated code. Review suggestions before running them.
