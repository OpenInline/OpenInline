# Inline completion with instruction-following models

Build with `npm run build` and supply the Go JSON produced by the [held-out fixture reconstruction](../heldout/behavior/README.md). The runner verifies the public Go corpus before making a request. Set `OPENINLINE_BENCH_KEY_FILE` in your local environment to the path of an owner-only API key file outside the checkout. The runner requires this variable.

~~~sh
node benchmarks/openai/luna.cjs pilot "$DATA/go-gaps.json" > "$DATA/luna-pilot.jsonl"
node benchmarks/openai/luna.cjs pilot "$DATA/go-gaps.json" gpt-6.1-terra > "$DATA/terra-pilot.jsonl"
~~~

## Using the template with another provider

Call `infillPrompt(language, { left, right })` from [the shared template](../../src/infill.ts) after choosing the context window. Use the returned `instructions` as the system or developer message and `input` as the user message. The input is a single document excerpt with a cursor marker inserted between the two strings. The helper selects a different marker if the document already contains it.

For example, given the prefix `return items[` and the suffix `]`, the default input is `return items[<|insert_here|>]`. An insertion of `i` produces `return items[i]`. Pass the excerpt as a regular string to the API client so tabs and newlines reach the model intact. Treat the returned text as literal document content, including any whitespace or escapes that belong to a string literal.

## Pilot and full replay

The pilot selects six frozen Go cases and six Markdown gaps across structure, facts, prose and passages. Review the pilot before selecting `full` for all 512 Go and 120 Markdown gaps. Each run starts fresh. An isolated HTTP 400 after a successful request is recorded against its fixture and makes the run exit unsuccessfully. Other request errors stop the run. Store results outside the checkout.

Requests use the Responses API with storage disabled, no reasoning effort, the responsive prefix and suffix, and limits of 128 output tokens for Go and 24 for Markdown. The user message contains the two context strings and the cursor marker. Each JSON line records the insertion after OpenInline postprocessing, model, status, token usage and request-to-processed-text latency. This non-streaming measurement includes the entire response and uses a 30-second timeout. The local FIM and editor benchmarks use different timing boundaries.

For Go, join rows to the source by numeric ID and pass the insertion as `text` to the [behavior grader](../heldout/behavior/README.md). Use the six selected rows for the pilot and the frozen-v1 grading mode on the complete 512-row run. For Markdown, compare each insertion in context using the [Markdown scoring criteria](../markdown/README.md#scoring-and-setup).

### Initial shared-template results

Each model received the same six Go and six Markdown gaps. Go used the behavioral grader. Markdown usability was reviewed with each insertion placed between its original prefix and suffix.

| Model and prompt | Go passed | Markdown usable (exact) | Median Go / Markdown latency |
| --- | ---: | ---: | ---: |
| Luna, earlier JSON context | 2/6 | 4/6 (3) | 1,211 / 591 ms |
| Luna, cursor marker | 2/6 | 5/6 (3) | 826 / 678 ms |
| Terra, cursor marker | 5/6 | 6/6 (5) | 1,138 / 1,185 ms |

Terra passed four Go cases with reference-equivalent edits and one with an alternative implementation. Luna still produced invalid Go on three cases. Its Markdown miss inserted a comma already present after the cursor. Two earlier Luna runs stopped at Go gap 343 with HTTP 400. The table uses the subsequent complete run with the same prompt. These small samples measure full-response latency and do not establish a model ranking for the full suites.

## Packaged VS Code pilot

After building the VSIX with `npm run package`, set `OPENINLINE_BENCH_KEY_FILE` as above and run `OPENINLINE_RESPONSES_PILOT=1 node test/editor/run.cjs` on macOS. This opt-in test uses live, billable OpenAI requests. The default editor suite uses its local fixture server.

The pilot launches a temporary VS Code profile, enables remote HTTPS for the OpenAI endpoint, and enters the key through OpenInline's password input using a private Chromium pipe. SecretStorage is in memory. Each model completes a small Go sum and a Markdown ownership note. The controller observes visible ghost text and sends Tab. The extension-host test checks the document, acceptance counter and Undo. It also types a conflicting character during a separate request, then checks a longer insertion after receiving streamed text.

In three clean VS Code 1.148.0 sessions, the median times below are measured from a manual trigger. First text is observed through the extension's generated-character counter (10 ms polling). Visible suggestion is the first observed ghost-text decoration (25 ms polling). Cancellation time runs from issuing the typing command until the extension records the aborted request. These short examples measure the editor path rather than general completion quality.

| Model | File | First text | Visible suggestion | Cancellation after typing, before text |
| --- | --- | ---: | ---: | ---: |
| GPT-6 Luna | Go | 399 ms | 474 ms | 31 ms |
| GPT-6 Luna | Markdown | 322 ms | 394 ms | 27 ms |
| GPT-6.1 Terra | Go | 811 ms | 943 ms | 28 ms |
| GPT-6.1 Terra | Markdown | 1,085 ms | 1,164 ms | 28 ms |

All twelve Tab presses inserted the suggestion and Undo restored the original text. The test uses manual triggering to exclude typing debounce, enables metrics, and raises the request timeout to eight seconds.

In a separate longer-output run, conflicting typing after the first text delta aborted all four active streams. The client recorded the abort in 85–95 ms with completion reuse enabled. The underlying provider can still finish or bill work already in flight.

## Frozen Go and fixed Markdown comparison

We sent 107 [frozen Go correctness gaps](../heldout/behavior/README.md) and the same 60 [Markdown comparison gaps](../markdown/model-comparison.tsv) to each model. There were 334 first attempts. The other 405 Go performance gaps were excluded. Go accepts reference-equivalent code and alternatives that pass the applicable checks. Markdown usability includes exact matches and alternate insertions reviewed in the original document for fit, syntax and factual consistency. Distinct alternatives were reviewed without model labels.

| Model | Suite | Quality on first attempt | First text p50 | Insertion ready p50 / p95 | Estimated usage USD |
| --- | --- | ---: | ---: | ---: | ---: |
| GPT-6 Luna | Go | 24 confirmed / 107, 2 request errors | 330 ms | 655 / 1,306 ms | $0.015302 |
| GPT-6.1 Terra | Go | 86 correct / 107 | 771 ms | 952 / 1,449 ms | $0.136428 |
| GPT-6 Luna | Markdown | 52 usable / 60, 30 exact | 283 ms | 352 / 615 ms | $0.001226 |
| GPT-6.1 Terra | Markdown | 59 usable / 60, 40 exact | 787 ms | 879 / 1,262 ms | $0.011985 |

Terra returned 51 reference-equivalent Go insertions and 35 passing alternatives. Luna returned 12 of each and 59 syntactically invalid insertions. Luna’s formal Go v1 score is incomplete because two requests failed. In separate retries, gap 137 failed to return a usable stream again and gap 376 produced invalid syntax. The table retains the original attempts. [Per-case verdicts, timings, token counts and estimated charges](frozen-results.tsv).

Requests ran serially on the Standard tier, alternating which model went first on each gap. The benchmark used the extension’s cursor-marker prompt, responsive context, streaming postprocessing and 128 Go / 24 Markdown output-token caps. First text measures the first nonempty text delta. Insertion-ready time ends at the local stopping rule or terminal event. Each percentile uses nearest rank over successful requests with that measurement, including empty insertions in ready timings. These are API timings, excluding debounce and VS Code rendering. The benchmark allowed 30 seconds per request. With a three-second cutoff Luna delivered 23 confirmed-correct Go insertions, Terra 86.

### Cost basis

The project key received HTTP 403 from the organization Costs API. These USD figures estimate Standard list-price usage from the API’s token receipts, before promotional credits or discounts. We kept each stream open after local stopping to obtain its final usage. Real typing, cancellation and early stream closure can change usage. Two first attempts had no usage receipt and are excluded from cost and latency. Receipt coverage was 165/167 for Luna and 167/167 for Terra.

| Model | Ordinary input | Cached input | 30-minute cache writes | Output | First-attempt estimated USD |
| --- | ---: | ---: | ---: | ---: | ---: |
| GPT-6 Luna | 42,223 | 6,983 | 72,729 | 6,288 | $0.016527 |
| GPT-6.1 Terra | 42,229 | 6,983 | 75,080 | 2,397 | $0.148413 |

Per million tokens, Luna’s ordinary input, cached input, 30-minute writes and output cost $0.10, $0.01, $0.125 and $0.50. Terra’s rates were $1.00, $0.05, $1.25 and $5.00. No 12-hour writes were reported. Total estimated first-attempt usage with receipts was $0.164940. One retry added $0.000062 in receipted usage; the other returned no receipt. [Luna pricing](https://developers.openai.com/api/docs/models/gpt-6-luna) · [Terra pricing](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

The organization dashboard showed an approximately $0.16 increase over the test period, consistent with the receipt-based estimate. The dashboard total covers organization activity during that period.

To repeat the run, set the key-file variable described above and build the extension. Use a fresh results path for an independent sweep. Reusing the same file resumes its recorded model and gap pairs, including errors. Each line carries a fingerprint of the complete sweep, including fixture revisions, prompts, model order, request settings, receipt collection mode and compiled completion filters. The runner rejects mismatched or older unmarked files before sending a request.

Both runners apply the editor’s output limit, cursor-marker check and local stopping rules. The frozen runner normally drains the stream for usage after a local stop. Add `--no-drain` to close the stream immediately at that stop. This can leave usage unavailable. In either mode, later text deltas cannot change the insertion. If the stream fails after a local stop, the default run keeps the insertion and records a missing receipt in `receiptError`. Exclude missing receipts from cost estimates.

~~~sh
node benchmarks/openai/frozen.cjs "$DATA/go-gaps.json" "$DATA/frozen-responses.jsonl"
~~~
