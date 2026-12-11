# Context experiments for OpenInline 0.4.0

**Keep ordinary completions unchanged.** A one-time Go instruction helped when the user knew what they wanted. Automatically summarizing every file added work on open, sometimes invented facts and made the 1.5B model less accurate. Only the standalone benchmark sent whole files to generate summaries. The extension now offers [guided completion](#guided-completion) on explicit request.

## Guided completion

A follow-up tested the same prompt builder used by **Complete with Instructions**. Each column counts reference matches out of 24. Each language has four tasks with three inputs per task. Every input has two opposing requirements, so a model seeing only the gap cannot satisfy both. These cases measure control over an ambiguous request. They do not estimate everyday acceptance rates.

| Guidance | Go 1.5B | Go 7B | Markdown 1.5B | Markdown 7B |
| --- | ---: | ---: | ---: | ---: |
| None | 3 | 4 | 0 | 3 |
| One-time instruction | 12 | 18 | 6 | 6 |
| Project convention | 15 | 16 | 7 | 9 |
| Convention and instruction | 15 | 18 | 9 | 10 |
| Example | — | — | 7 | 10 |
| Example and convention | — | — | 13 | 15 |
| Example and instruction | — | — | 10 | 14 |
| All three | — | — | 17 | 17 |

The Go cases cover letter case, time zones, Base64 encoding and rounding. Each convention was reused across three functions with different identifiers. Markdown cases cover issue references, dates, release tags and branch names. Each example used a different value from the target. Both models matched 17 Markdown cases with all three inputs, but 1.5B satisfied both sides of only six pairs and 7B satisfied seven. These are formatting tasks. We did not grade long-form prose.

We also paired the same one-time instruction with an unrelated convention or one that required the opposite result. Markdown requests included the corresponding example. Conflicting guidance cut Go matches from 12 to 3 on 1.5B and from 18 to 12 on 7B. Markdown fell from 6 to 0 and from 6 to 3 respectively. That prompted the **Skip project guidance once** option. Ordinary suggestions never use these inputs.

The [main comparison](guided.tsv) and [conflict check](stress.tsv) cover 864 warm requests on the two local models. The `pairs` column counts inputs where both opposite choices matched. Gains and losses compare against the unmodified prompt in the main comparison and the instruction alone in the conflict check. Median latency excludes time spent entering guidance. See the [cases and prompt variants](guided.cjs).

After building the extension, run the following with the server’s exact model ID. Both suites use synthetic data and need no downloaded Go files.

```sh
for suite in guided stress; do
  node benchmarks/context/run.cjs http://127.0.0.1:8000/v1 "$MODEL" "$suite" > "$OUT/$suite.jsonl"
done
```

## Automatic project guidance

We replayed 188 gaps per model with no one-time instruction. Both Qwen2.5-Coder checkpoints ran locally in oMLX (1.5B 8-bit and 7B 4-bit). Each of the 48 convention-sensitive cases had a rule that resolved an ambiguity. The other 140 were ordinary gaps from the existing corpus. Every ordinary Go file received the same UTC rule. Every ordinary Markdown file received the same OPS issue convention, the example `Issue: OPS-179`, or both. Across 1,088 warm requests there were no timeouts.

| Cases | Model | No guidance | Convention | Example | Both |
| --- | --- | ---: | ---: | ---: | ---: |
| Convention-sensitive Go (24) | 1.5B / 7B | 3 / 4 | 15 / 16 | — | — |
| Convention-sensitive Markdown (24) | 1.5B / 7B | 0 / 3 | 7 / 9 | 7 / 10 | 13 / 15 |
| Ordinary Go (80) | 1.5B / 7B | 38 / 39 | 37 / 38 | — | — |
| Ordinary Markdown (60) | 1.5B / 7B | 40 / 42 | 37 / 42 | 35 / 43 | 36 / 43 |

Counts are reference matches except for ordinary Markdown, which includes usable alternatives. New Markdown alternatives were reviewed without their model or strategy labels. On the 24 formatting cases, 1.5B copied the example’s exact sample value on 17 requests with the example alone and 11 with both. On 7B those counts were 10 and 4. The sample value was always different from the intended value.

The median paired change on ordinary gaps was under 1 ms in magnitude for a convention alone. Adding both Markdown fields cost 1.4 ms on 1.5B and 9.3 ms on 7B. These timings include generation and stopping. They exclude editor debounce, rendering and reading a configuration file. Each variant ran once per gap, so tail timings are descriptive.

Keep ordinary autocomplete unchanged for now. The results support trying per-field Markdown guidance, for example applying an issue convention only after an `Issue:` label. This benchmark did not test a relevance detector. See the [full results](automatic.tsv) for paired gains, losses and latency. Run the `automatic` suite with the reconstructed Go input described [below](#reproduce).

### Project-wide conventions

Three [example project files](projects/README.md) define conventions for an HTTP API, a command-line tool and a queue worker. We compared a concise rule (30–82 characters per language) with an expanded explanation of the same policy (201–223). We also simulated a handbook that adds adjacent policies (338–382 characters per language). The real extension rejects the handbook files because a field exceeds 240 characters. Only the benchmark injected their contents. A Markdown example or one-time instruction would introduce another variable, so we omitted both.

These are warm, paired Qwen2.5-Coder requests on oMLX. Each cell lists 1.5B 8-bit / 7B 4-bit. We replayed the same gap once per arm, rotating the arm order. Go scoring compares the filled file after gofmt. Markdown scoring uses the expected completion, with usable alternatives also counted on the ordinary set. New alternatives were reviewed without model or arm labels. This measures prompt effects, excluding editor debounce, configuration reads and rendering.

| Cases per model | None | Concise | Expanded | Simulated handbook |
| --- | ---: | ---: | ---: | ---: |
| Matching Go (24) | 16 / 10 | 24 / 24 | 24 / 24 | 24 / 24 |
| Matching Markdown (24) | 0 / 0 | 20 / 16 | 20 / 15 | 20 / 16 |
| Ordinary Go (80) | 38 / 39 | 37 / 38 | 37 / 39 | 37 / 39 |
| Ordinary Markdown (60) | 40 / 42 | 37 / 42 | 32 / 44 | 33 / 44 |
| Local exception, Go (9) | 5 / 8 | 5 / 7 | 3 / 5 | 6 / 7 |
| Local exception, Markdown (9) | 3 / 3 | 4 / 3 | 4 / 4 | 4 / 4 |

The matching cases reuse three policies across eight task names per language. They test whether a model can apply a project rule and often supply the missing term directly. The ordinary cases use the existing public Go and Markdown corpus, with one project assigned to each gap in rotation within its language. A separate set probes 18 exceptions where the surrounding code or prose establishes the answer. For a successful dry run, the runbook explicitly said to post results to `queue-testing`. Both models supplied that channel unaided. With any version of the production paging convention, both supplied `queue-primary` instead.

Across ordinary gaps, the concise rules changed paired median latency by +0.2 to +2.0 ms depending on language and model. Expanded rules added +1.2 to +5.2 ms and simulated handbooks +2.2 to +10.8 ms. All 1,648 requests completed. The longer files changed wording and, in the handbook arm, introduced extra policies, so this is a comparison of writing styles rather than a pure token-length experiment.

Use a short rule for an intentional guided completion. These results do not support enabling project-wide guidance on every keystroke or lifting the field limit. See the [per-project scores, gains, losses and timings](profiles.tsv). To reproduce the ordinary and matching cases, run the `profiles` suite with the reconstructed Go snapshot as described [below](#reproduce). The `profilesBoundary` suite requires no snapshot.

### Issue fields

A narrower follow-up applied guidance only at an empty Markdown `Issue:` field. We tested plain labels, bullets, bold labels and lowercase labels. Six ticket numbers and three project keys appeared across four templates, including fields with an earlier issue or unrelated build number nearby. All four variants ran on both models, for 384 warm requests.

| Result (1.5B / 7B) | No guidance | Convention only | Convention + format | Convention + concrete example |
| --- | ---: | ---: | ---: | ---: |
| Correct ID when the ticket was given (24) | 0 / 0 | 1 / 10 | 17 / 10 | 3 / 8 |
| No suggestion when the ticket was unknown (12) | 6 / 12 | 8 / 8 | 0 / 0 | 0 / 0 |

With an unknown ticket, both models echoed the literal `<number>` placeholder on all 12 format-example requests. With a known ticket, the concrete example’s number appeared in 20 of 24 outputs on 1.5B and 11 on 7B. The trigger left all 12 off-label prompts and completions unchanged on each model. These controls included only an owner field and unfinished prose. They do not establish that a line-based trigger handles code fences or other Markdown structures.

A format example helped 1.5B when the number was known. On 7B it added no exact matches over the convention alone. An empty field by itself is insufficient evidence to offer an ID. We have not enabled automatic issue formatting in the extension.

See [per-group results and timings](issue-field.tsv). In that table, `exact` counts nonempty reference matches. Use `empty` to evaluate abstention. The `sample` and `placeholder` columns count outputs containing the example number or literal placeholder. To replay these synthetic cases after building the extension, run:

```sh
node benchmarks/context/run.cjs http://127.0.0.1:8000/v1 "$MODEL" issueField > "$OUT/issue-field.jsonl"
```

## Ordinary autocomplete

The Go columns count matches after formatting out of 80. The Markdown columns count usable suggestions out of 60, including alternatives. Each model saw the same gaps. The first row uses the normal current-file prompt.

| Extra context | Go 1.5B | Go 7B | Markdown 1.5B | Markdown 7B |
| --- | ---: | ---: | ---: | ---: |
| None | 38 | 39 | 40 | 42 |
| General instruction as plain text | 37 | 38 | 36 | 41 |
| General instruction as a comment | 39 | 37 | 36 | 40 |
| General instruction as a separate file | 32 | 42 | 34 | 42 |
| Project conventions | 33 | 41 | 32 | 43 |
| Fixed example | 31 | 41 | 30 | 40 |
| Outline | 32 | 44 | 30 | 44 |
| Summary | 34 | 42 | 33 | 43 |
| Summary and outline | 33 | 45 | 33 | 43 |
| Summary and instruction | 33 | 42 | 34 | 42 |

On 7B, the summary and outline helped seven Go cases and hurt one. Median latency rose from 258 to 306 ms. Matches delivered within 250 ms fell from 21 to 13. On 1.5B the same combination helped one and hurt six. With Markdown, adding the summary and outline to 7B helped six cases and hurt five.

Summaries were not consistently factual. In one note, 1.5B turned a meeting time into an invented date. In a report with six incomplete responses, 7B invented a survey size of 100. We saw these errors in the summaries themselves.

### Did the improvement hold up?

We repeated the comparison on 61 Go files from different repositories and 24 gaps in longer Markdown documents. All four columns here require a reference match. Other valid wording earns no credit, so the Markdown numbers are not comparable with the usability counts above.

| Extra context | Go 1.5B | Go 7B | Markdown 1.5B | Markdown 7B |
| --- | ---: | ---: | ---: | ---: |
| None | 34 | 37 | 0 | 3 |
| File name only | 33 | 39 | 0 | 2 |
| Empty summary file | 32 | 34 | 0 | 3 |
| Summary | 29 | 34 | 0 | 3 |
| Outline | 26 | 35 | 0 | 2 |
| Summary and outline | 27 | 35 | 0 | 2 |

The 7B gain did not repeat. On this set, the summary and outline helped three Go cases and hurt five. The file name alone helped two, which warrants a larger test. Adding even an empty file changed answers, so we cannot attribute every difference to the contents of the summary.

## File labels

This follow-up used the same two checkpoints and request settings. It required no summary or additional model call. We reconstructed all 512 Go gaps from 119 repositories and kept the immediate parent directory from the pinned snapshot. For the 28 files at the repository root we used the filename alone. The extension does not send these new labels.

We tried `Golang routers/create.go` and `// Golang routers/create.go` as separate first lines after the FIM prefix marker. A third variant placed `<|file_sep|>routers/create.go` on a line before the FIM prefix marker. The model still saw exactly the same code on either side of the cursor. No related code snippets were attached.

We scored 512 gaps per model. A gain means a previously missed gap matched after formatting. A loss means the reverse.

| Prompt | 1.5B matches | 1.5B gains / losses | 7B matches | 7B gains / losses |
| --- | ---: | ---: | ---: | ---: |
| None | 237 | — | 283 | — |
| Plain label | 231 | 9 / 15 | 277 | 6 / 12 |
| Comment | 235 | 6 / 8 | 280 | 5 / 8 |
| Path with file separator | 221 | 16 / 32 | 288 | 15 / 10 |

Neither text label improved the overall score. Their median paired latency cost was under 1 ms on both models. Qwen’s path marker gained five matches on 7B and lost 16 on 1.5B. On 7B, three of the five extra matches came from the initial 80 cases. The other 432 cases gained two. When the start of the file fell outside the context window, the marker gained one match on 7B and lost eight on 1.5B across 231 gaps. These results do not support adding a label by default.

On the original 80 Go gaps we also tried the filename alone after Qwen’s file separator and a comment that included the package, such as `// Golang routers/create.go (package api)`. The benchmark scanned up to the first 8,192 characters before the cursor for the package declaration. All 512 names agreed with Go’s parser. The package and directory names were identical in 428 cases.

| Prompt | 1.5B matches | 1.5B gains / losses | 7B matches | 7B gains / losses |
| --- | ---: | ---: | ---: | ---: |
| None | 38 | — | 39 | — |
| Plain label | 37 | 3 / 4 | 39 | 2 / 2 |
| Comment | 39 | 2 / 1 | 38 | 0 / 1 |
| Path with file separator | 35 | 2 / 5 | 42 | 4 / 1 |
| Comment with package | 39 | 2 / 1 | 38 | 0 / 1 |
| Filename with file separator | 36 | 2 / 4 | 40 | 3 / 2 |

The path marker looked promising on 7B in the 80-case sample, so we ran it on the other 432 cases in a separate session. We repeated 27 baseline requests per model to check consistency. All 54 repeats produced the same suggestion digests. We omit paired timing differences for path comparisons across sessions.

See [file label results](metadata.tsv) for paired wins and losses, response times and subsets. The full-prefix group includes all text before the gap. In the truncated-prefix group some of that text fell outside the context window. The sample, replication and remaining groups partition the 512 cases into the original 80, the next 61 and the remaining 371. Other groups overlap. Each timing delta is the median of the per-gap differences against the unmodified prompt. Timing excludes grading and editor overhead.

To repeat this comparison, use the same setup as in [Reproduce](#reproduce). The optional `--parent` flag extracts just the parent name alongside the usual fields.

```sh
"$DATA/venv/bin/python" benchmarks/heldout/reconstruct.py "$DATA" --parent > "$OUT/labels.json"
node benchmarks/context/check.cjs --go --parent < "$OUT/labels.json"
for suite in metadata marker; do
  node benchmarks/context/run.cjs http://127.0.0.1:8000/v1 "$MODEL" "$suite" \
    < "$OUT/labels.json" > "$OUT/$suite.jsonl"
done
```

## Context outside the current window

We added a declaration or heading only when it fell entirely outside the normal prompt. The pilot used 39 gaps per model. We compared no added context with a comment and a source excerpt. Each cell lists reference matches in that order.

| Missing information | Gaps | 1.5B | 7B |
| --- | ---: | ---: | ---: |
| Enclosing Go function signature | 3 | 2 / 2 / 2 | 2 / 2 / 2 |
| Go parameter or result types | 12 | 5 / 4 / 4 | 5 / 5 / 5 |
| Go receiver type and other methods | 12 | 3 / 5 / 3 | 6 / 6 / 6 |
| Markdown parent headings | 12 | 0 / 0 / 0 | 1 / 1 / 1 |

We planned to expand a variant if it gained two matches on one model or improved both. Only receiver comments qualified. In one 1.5B case the extra information corrected a method name. In the other the model stopped after the expected line.

On 70 additional gaps from 41 repositories, the gain disappeared. Receiver comments took 1.5B from 28 to 27 matches and 7B from 41 to 37. They added a median of 3.3 ms and 13.2 ms respectively to paired requests. We kept the normal prompt unchanged.

The signature sample is too small to draw a conclusion. The Markdown gaps came from long OpenInline documents. Most missing headings were document titles. In one issue-reporting example, headings prompted 7B to suggest “exact steps to reproduce” instead of a dashboard link. Neither matched the original wording. Exact phrase matches alone say little about prose quality.

### Method and replay

The [Go helper](scope.go) uses Go’s parser on the file with a placeholder at the gap. It looks for the enclosing function, its receiver, other methods on that receiver and same-file types named in its parameters or results. It skips large declarations and can miss context in incomplete code. The [selector](scope.cjs) tracks active Markdown headings outside fenced code blocks and caps each excerpt at 768 characters. It orders gaps by a hash of the case ID and takes up to 12 per category, with one case per Go repository within each pilot category. No gap appears in both rounds.

For Go, the source variant uses Qwen’s file separator with a virtual Go file. For Markdown, it prepends the headings directly. Comments use the language’s own syntax. All variants preserve the surrounding text. The 514 requests were made with the same model settings as the original experiments. Timings exclude extraction, which ran once before inference. This benchmark does not add a Go dependency to the extension.

After the [reproduction setup](#reproduce), run these commands with Go installed and the pinned documentation revision available locally.

```sh
node benchmarks/context/check.cjs --go --scope < "$OUT/gaps.json"
for suite in scope receiver; do
  node benchmarks/context/run.cjs http://127.0.0.1:8000/v1 "$MODEL" "$suite" \
    < "$OUT/gaps.json" > "$OUT/$suite.jsonl"
done
```

See the [pilot](scope.tsv) and [receiver follow-up](receiver.tsv) for paired gains, losses and request latency.

## What a hint can change

A single comment changed both models’ answer to the same Go prompt. For `return strings.▏(s, value)`, asking whether the string starts with the value produced `HasPrefix`. Asking whether it ends with the value produced `HasSuffix`. The comment was part of the prompt only.

| Context supplied | Go 1.5B | Go 7B | Markdown 1.5B | Markdown 7B |
| --- | ---: | ---: | ---: | ---: |
| None | 5 | 4 | 2 | 0 |
| Plain instruction | 20 | 18 | 4 | 3 |
| Instruction as a comment | 20 | 20 | 5 | 6 |
| Comment above the cursor line | 20 | 20 | 5 | 7 |
| Instruction as a separate file | 18 | 17 | 4 | 9 |
| Project convention | 15 | 18 | 7 | 12 |
| Example | 13 | 20 | 10 | 19 |
| Convention and example | 17 | 18 | 9 | 20 |

Each column counts matches out of 24. These are deliberately ambiguous tasks. The baseline never sees the request and cannot satisfy both choices for the same gap. With a prefix comment, 1.5B followed **both** opposing instructions on 8 of 12 Go pairs and 7B did so on 9 of 12. Many Markdown examples contain the desired answer verbatim.

### Can the model apply an example to a new value?

We reused the Go gaps and gave the model a test with an expected result. For Markdown we supplied a different value in the requested format. For example, the model saw `file-upload` and had to format “Network Access” as `network-access`. Each column counts reference matches out of 24.

| Context supplied | Go 1.5B | Go 7B | Markdown 1.5B | Markdown 7B |
| --- | ---: | ---: | ---: | ---: |
| None | 5 | 4 | 5 | 7 |
| One-time hint | 20 | 20 | 8 | 8 |
| Test or example | 6 | 13 | 7 | 13 |
| Hint with test or example | 19 | 22 | 11 | 15 |

For Go, the hint alone got most of the benefit. Adding a test helped 7B by two matches and cost 1.5B one. Both models did better with a hint and a Markdown example than with either on its own. This measures formatting, not the quality of new prose.

## When the missing detail is far away

We put a function name or platform name near the start of a synthetic file. The normal window could not see it. Each column counts matches out of 24.

| Extra context | Go 1.5B | Go 7B | Markdown 1.5B | Markdown 7B |
| --- | ---: | ---: | ---: | ---: |
| None | 0 | 0 | 0 | 0 |
| Summary | 0 | 0 | 3 | 17 |
| Declarations or headings | 18 | 23 | 15 | 19 |
| Summary and outline | 23 | 24 | 21 | 19 |
| Opening paragraph or declaration | 22 | 21 | 23 | 22 |

A simpler approach also worked here. Prepending complete lines from the first 512 characters of the file to the local prefix recovered all 24 names in all four columns. A longer prompt using the extended context window did too. On the original 80 Go cases, prepending the file opening gained just one match per model. Extending the window gained one match on 1.5B and four on 7B. For the 63 affected Go prompts, extending the window added a median of 20 ms and 44 ms respectively compared with replaying the same gaps.

The short introduction was selected by design. It shows what happens when we supply the relevant passage. It does not measure how often we can find that passage in real files. Replacing the outline with an outdated one caused the 7B model to insert the old name verbatim in 23 of 24 Go cases. An outdated summary produced the old name in 17 of 24 Markdown cases. Invalidate context after meaningful edits, including renames.

## Cost of generating a summary on file open

| Warm oMLX request | 1.5B median | 1.5B p95 | 7B median | 7B p95 |
| --- | ---: | ---: | ---: | ---: |
| Summarize one Go file | 181 ms | 335 ms | 410 ms | 942 ms |
| Summarize one short Markdown file | 124 ms | 128 ms | 162 ms | 253 ms |
| Complete Go without a summary | 161 ms | 429 ms | 253 ms | 329 ms |
| Complete while a summary runs | 321 ms | 548 ms | 675 ms | 1,412 ms |
| Cancel the summary as typing starts | 185 ms | 428 ms | 483 ms | 563 ms |
| Cancel on three rapid switches | 168 ms | 429 ms | 382 ms | 458 ms |
| Complete using a cached summary | 158 ms | 360 ms | 278 ms | 336 ms |

The summary runs peaked at 3.35 GB for 1.5B and 6.17 GB for 7B. For comparison, the main completion runs peaked at 3.32 GB and 5.94 GB. A client abort does not guarantee that the server can immediately interrupt prompt processing. An idle delay would reduce overlap but would not remove the cost when typing starts during a summary.

A summary request sends the entire eligible document even if the user never requests a completion. Existing warm-up sends a fixed string. A future prototype should require explicit consent, respect file exclusions, limit input size, keep summaries in memory and discard results from outdated document versions.

## How we tested

These model comparisons run outside the editor. The original experiments used 7,402 foreground completion requests across both checkpoints, excluding warm-ups, summary requests and reused results. The [file label follow-up](#file-labels) added 4,470 requests including 54 repeated baselines. We used the OpenInline 0.3.0 prompt builder, streaming client and stopping rules directly. We ran [Qwen2.5-Coder 1.5B Base 8-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit/tree/3f5e9928d58e9fc4071265862aa220cfd4258ab8) and [7B Base 4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-4bit/tree/cab20e400ce53ba487d9403ad7fddc3db793277b) separately on an M5 Ultra Mac Studio with 256 GB of memory. The local oMLX server used one request slot, no paged cache and ordinary decoding. We used temperature zero, a 3-second completion timeout, the responsive context preset and limits of 128 Go tokens or 24 Markdown tokens. There was no editor, cross-file definition lookup or suggestion cache in the request path.

We removed the target before constructing any summary, outline or expanded window. For the generated summary, the non-FIM request used the whole remaining file and asked the same model for a one-sentence description. We allowed up to 48 tokens and kept the first sentence or available fragment. A summary was generated once per gap and reused across prompt variants. This simulates a cache hit. The timing tests issued fresh background requests to simulate misses.

- **Corpus.** We sampled 80 files from 58 repositories in the [512-gap Go set](../README.md#base-models-for-go-completion), with 20 per size band (1,000–3,499, 3,500–6,999, 7,000–12,999 and 13,000–21,999 characters after removing the target). The local prompt omitted some text in 63 cases. The 60 [Markdown cases](../markdown/README.md) include 12 short examples, 18 passages and 30 holdouts. All fit in the local window.
- **Replication.** We selected one Go file from each of the other 61 repositories. We also removed 24 phrases from eight OpenInline documents at the 0.3.0 merge. We separated special-token delimiters in the documentation to keep them literal. The gaps in each document share context. Two controls isolate the effect of adding a file marker and name (`filename`) or including an empty summary file (`empty`).
- **Intent and transfer.** Each language has 12 pairs of identical gaps with opposing requests. The first set deliberately supplies hints, conventions and examples that can include the target. The transfer set supplies Go test expectations or a different Markdown example with the same desired format. These are simulated inputs. The benchmark does not read editor history or discover project files.
- **Distant context.** We changed one name near the top of a synthetic file while keeping the local prompt identical. Twelve pairs per language use repeated boilerplate to put that name outside the window. Stale variants substitute the other file’s context. These probes isolate recall of a specific name.
- **Extended context.** We tried a summary as an inline comment (`inline`), the file opening (`top`), up to three distant lines sharing words with the cursor context (`related`), the opening and those lines (`hybrid`), and the extended preset (`long`). The repeated baseline produced identical suggestions on all 140 original cases for each model.
- **Timing.** We replayed 24 Go gaps per model. A background request started 50 ms before the completion. We let it run, cancelled it when typing started, or cancelled three successive requests 50 ms apart to simulate switching files. We also measured the baseline and a previously cached summary.

Go matches require the whole reconstructed file to match the reference after `gofmt`. A match does not establish that a suggestion compiles or behaves correctly. Markdown matches ignore differences in whitespace. For the 60-case Markdown set, one AI reviewer also counted usable alternatives that fit without editing or unsupported claims. We retained earlier grades for identical insertions and reviewed new distinct answers without model or strategy labels. This subjective check cannot predict user acceptance.

Each within-suite comparison uses the same gaps and rotates the order of strategies. Timings measure warm requests through the final suggestion, excluding rendering, editor debounce and grading. Summary generation is timed separately. Server memory is the macOS process’s physical footprint sampled every 100 ms, in decimal GB. Results from these small samples should guide further testing rather than predict results on another machine.

## Reproduce

Build with `npm ci --ignore-scripts` and `npm run build`. Start one checkpoint on a loopback server. Use its exact model ID. Go scoring needs `gofmt`. To reproduce the corpus, follow the [Go snapshot instructions](../README.md#reproduce-the-512-cases) to set up `$DATA` and its Python environment. Set `$MODEL` to the server’s model ID. Replication needs the 0.3.0 merge commit in the local Git history.

```sh
node benchmarks/context/check.cjs
OUT=$(mktemp -d)
"$DATA/venv/bin/python" benchmarks/heldout/reconstruct.py "$DATA" > "$OUT/gaps.json"
node benchmarks/context/check.cjs --go < "$OUT/gaps.json"
for suite in corpus replication intent transfer distant timing extended; do
  node benchmarks/context/run.cjs http://127.0.0.1:8000/v1 "$MODEL" "$suite" \
    < "$OUT/gaps.json" > "$OUT/$suite.jsonl"
done
```

The three synthetic suites (`intent`, `transfer`, `distant`) can run without the snapshot. The other suites send full gap-removed files to the local server. Use only the pinned public inputs. The runner outputs measurements and short digests, omitting file contents, generated summaries and completions. Keep raw data outside the repository. In the recorded extended trials, identical prompts reused an earlier answer and only fresh requests contributed to timing. The standalone runner regenerates them.

[Aggregate results](results.tsv) list matches, wins and losses against the same cases without extra context, plus median and 95th percentile latency. The extended trials use a fresh baseline (`repeat`). [Paired results](paired.tsv) list matching strategies per gap. See [prompt construction](prompts.cjs) for the exact text and marker placement.
