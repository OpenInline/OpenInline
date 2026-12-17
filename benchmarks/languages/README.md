# Additional language tests

Each case has one `<gap>` in `source`, a reference insertion in `answer` and a separate assertion in `check`. Only the code around the gap goes into the prompt.

The [expanded set](expanded.json) adds 48 cases covering generics, standard library calls, Unicode, nested blocks and other common edits. The [0.5.0 validation set](validation.json) adds six more per language. The original benchmark includes 108 reference programs, 27 per language. The Node.js sets reuse the same hostname prompt with two different assertions. We kept both for comparison with earlier runs.

## OpenInline 0.11.0 Java FIM

[Results and methodology](https://docs.openinline.dev/performance/java-fim/) · [Aggregate measurements](java-fim.json)

The 37 Java fixtures here cover specific editing regressions. The larger evaluation used separate source panels and standalone Java tasks. Its published record contains counts and timing summaries only. No source projects, predictions or model weights are included.

## Stopping checks

These cases test what happens when the model keeps writing after a valid insertion. The checker streams the reference and the `extra` text through OpenInline, checks the insertion, then runs only the checked-in reference program. The stopping cases are separate from the historical scores below.

| Language | Flag | Original | Stopping | Total |
| --- | --- | ---: | ---: | ---: |
| [Node.js JavaScript](stopping.json) | `--nodejs` | 27 | 5 | 32 |
| [TypeScript](stopping.json) | `--typescript` | 27 | 5 | 32 |
| [Python](stopping.json) | `--python` | 27 | 6 | 33 |
| [Java](java-stopping.json) | `--java` | 27 | 10 | 37 |

After [building](#run-the-samples), use a language flag to check one set or collect suggestions from a local FIM server. For example, to test Python, substitute your model ID and loopback API base below.

```sh
node benchmarks/languages/check.cjs --python
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --python
```

Single-language runs send only the code around each gap, with temperature zero, a 128-token limit and a three-second timeout. The runner reports time to first text (`firstMs`) and completion time (`ms`) after a warm-up. Report the cases prefixed with `stopping-` separately. They target specific editing boundaries, and the surrounding code can admit several reasonable implementations. Exact matches are one way to pass. Review other insertions before grading them.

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

The checker verifies all 134 reference insertions one character at a time and runs only the checked-in programs. To collect suggestions, substitute your loopback API base and model ID below. Set `OPENINLINE_BENCH_KEY` if required.

```sh
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare --extra
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare --expanded
node benchmarks/languages/run.cjs http://127.0.0.1:8000/v1 qwen-coder-base --compare --validation
```

Omit `--compare` to run only the language-specific rules. The runner prints JSON records with insertions, exact matches and elapsed time. It never executes generated code. Review suggestions before running them.

## Cross-file definitions in VS Code

The 0.11.0 preview (`3ea75d7`) ran in isolated VS Code profiles against oMLX 0.8.5 on an M5 Ultra Mac Studio. Each synthetic project put a method and distractors in a second file. We triggered manually, disabled reuse, accepted offers and checked undo. Built-in providers resolved TypeScript and JavaScript. A test provider supplied known locations for Java, Python and Rust. These results test excerpt selection and generation with known definitions. They do not measure language server reliability.

| Language | Requests per setting | Exact without definitions | Exact with definitions |
| --- | ---: | ---: | ---: |
| Java | 96 | 4 | 92 |
| TypeScript | 24 | 1 | 24 |
| JavaScript | 24 | 2 | 24 |
| Python | 24 | 1 | 24 |
| Rust | 24 | 1 | 24 |

We reused 12 API designs per configuration, six after a dot and six after two typed characters. All languages used Qwen2.5-Coder 1.5B and 7B MLX Q8. Java also used each size’s Java FIM v0.1.0 LoRA on Q8 and standalone Q4 and Q8 builds. Without an eligible declaration, all 40 control insertions stayed unchanged. With an unrelated definition, two improved and three regressed on 24 controls.

The separate timing pass used both base models and the two Q8 Java standalone builds. We reversed the order, allowed 155 ms to settle before each trigger and polled every 2 ms until the first offer or silence. Across 144 targeted pairs, the median paired increase was 10 ms. This includes generation and excludes rendering. Two definition lookups timed out. The inputs deliberately made the method hard to infer from local text.
