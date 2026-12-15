# Additional language tests

Each case has one `<gap>` in `source`, a reference insertion in `answer` and a separate assertion in `check`. Only the code around the gap goes into the prompt.

The [expanded set](expanded.json) adds 48 cases covering generics, standard library calls, Unicode, nested blocks and other common edits. The [0.5.0 validation set](validation.json) adds six more per language. The original benchmark includes 108 reference programs, 27 per language. The Node.js sets reuse the same hostname prompt with two different assertions. We kept both for comparison with earlier runs.

## Java stopping checks

The [10 additional Java cases](java-stopping.json) exercise method boundaries, synchronized blocks, lambdas, text blocks, comments and expression continuations. They are separate from the historical scores below. Each `extra` field simulates output after a valid answer. The checker streams both parts through OpenInline, verifies the insertion, then compiles and runs only the checked-in reference with its assertion. Use JDK 17 or newer.

After building, run `node benchmarks/languages/check.cjs --java` to check all 37 Java programs. To collect suggestions for the same cases, use a local FIM server and its model ID.

```sh
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --java
```

The Java run sends only the code around each gap, with temperature zero, a 128-token limit and a three-second timeout. It reports time to first text (`firstMs`) and completion time (`ms`) after a warm-up. Keep the 27 original cases and 10 cases prefixed with `stopping-` separate when comparing results. An exact match is one possible solution. Review other insertions before grading them. The runner never executes model output.

## OpenInline 0.5.0

We graded the insertion in the completed program with its assertion. Counts include alternative implementations. Both public Qwen2.5-Coder MLX checkpoints ran locally with oMLX, automatic stopping and the responsive context window.

| Checkpoint | TypeScript / 27 | Node.js / 27 | Python / 27 | Java / 27 | Total / 108 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.5B 8-bit | 25 | 23 | 23 | 23 | 94 |
| 7B 4-bit | 23 | 25 | 25 | 25 | 98 |

On the original 21 Python cases, stopping after a completed return expression increased 1.5B passes from 18 to 19. The 7B model passed 19 in both runs. The p95 time to a finished suggestion fell from 397 to 122 ms for 1.5B and from 662 to 141 ms for 7B. Two short requests had previously continued into an unrelated function.

Adding the synthetic filename (for example, `Demo.py`) inside the FIM prefix produced 94/108 and 100/108 passes respectively. The six new cases per language check examples such as Unicode byte lengths, queue operations and preserving zero values. These small tests exercise specific behavior, and they do not establish a general language ranking. [Per-gap verdicts and timings](../preview-0.5/context-language.tsv)

We also opened each of the 24 new files in an isolated VS Code profile with additional languages enabled. The installed OpenInline provider returned the same insertion as the direct runner on every file with both models. The 1.5B model passed 18/24 with a 141 ms median callback, and 7B passed 19/24 with a 156 ms median. The driver invoked the provider directly and checked that the edit preserved text outside the gap. [Editor timings and grades](../preview-0.5/language-editor.tsv)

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

From the repository root, use Node.js 22+, Python 3 and JDK 17 or newer with `java` and `javac` on the path.

```sh
npm ci --ignore-scripts
npm run build
node benchmarks/languages/check.cjs
```

The checker verifies all 118 reference insertions one character at a time and runs only the checked-in programs. To collect suggestions, substitute your loopback API base and model ID below. Set `OPENINLINE_BENCH_KEY` if required.

```sh
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare --extra
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare --expanded
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare --validation
```

Omit `--compare` to run only the language-specific rules. The runner prints JSON records with insertions, exact matches and elapsed time. It never executes generated code. Review suggestions before running them.
