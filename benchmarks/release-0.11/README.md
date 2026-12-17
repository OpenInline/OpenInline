# OpenInline 0.11.0 release comparison

[Go](https://docs.openinline.dev/performance/go-fim/) · [Java](https://docs.openinline.dev/performance/java-fim/) · [Markdown](https://docs.openinline.dev/performance/markdown/) · [Model switching](https://docs.openinline.dev/performance/#switching-languages-in-vs-code)

We compared both sizes of Go FIM v0.3.0, Java FIM v0.1.0 and Markdown FIM v0.2.0. These are model prereleases. The [published extension](https://github.com/OpenInline/OpenInline/releases/tag/v0.11.0) used [commit 7644123](https://github.com/OpenInline/OpenInline/commit/7644123fe6d8d316a00c2440c6c2c662bc500650). The VSIX SHA-256 was `58d8deb404af9d20f486b68007be4706164429a8f204991d1f8435c02e2f498d`.

## Read the records

- [Weight fingerprints](weights.tsv) identify the exact files. Base Q4 and Q8 are affine conversions of Qwen2.5-Coder Base with group size 64. Other conversions can give different results. Each separate adapter uses the matching unadapted model. A fused download already includes the adapter. `7b-prior4` is Go FIM v0.2.0.
- [Timings](timings.tsv) cover 26,022 serial requests, including silent results and repeats. Three warm-ups per configuration are separate. Cold latency is the first short request after discovery, with an eight-token cap. Client CPU is mean process CPU time per request. Server CPU uses process CPU time divided by elapsed time, with 100% representing one logical core. We converted raw Mach ticks with the measured 125/3 ns timebase. We sampled macOS physical footprint every 100 ms and report the peak over the configuration, including loading. GB is decimal and MiB is binary.
- [Go](go.json), [Java](java.json) and [Markdown](markdown.json) contain aggregate scores. Timings are milliseconds. The main timing panels are 512 Go gaps, 512 Java gaps and 600 Markdown gaps. `sameAsLoRA` and `sameAsBase` count identical visible answers on those panels, including silence. The primary measure for each language differs. Never combine them into one quality score.
- [Editor checks](editor.json) cover separate VS Code interactions. The live editor tests used the same VSIX and disposable profiles. The first attempt stopped at an editor-focus check before sending a request. The driver then opened the expected file before waiting for focus.

## Repeating the comparison

Use an M5 Ultra Mac Studio with 256 GB unified memory and official oMLX 0.8.5. Launch a fresh server for each configuration with one request slot, no server cache and Burst Decode off. Use a private model directory, greedy Qwen FIM, responsive context, automatic stopping and a 3 s timeout. Turn off definitions, guidance and completion reuse. Call the release’s generation function after constructing the prompt. Run one model at a time, with the same ordered prompts for each model in a language. Models ran in separate blocks, so small differences can reflect run order. The benchmark used existing evaluation panels. These results measure regression behavior, not user acceptance or performance on unseen projects.

The timer includes the streamed response and OpenInline’s decision to show or suppress it. It excludes prompt construction, keystroke delay and rendering. First text measures the first nonempty chunk where present. Median uses the middle value or average of the two middle values. Tail percentiles use nearest rank. Requests per second use the elapsed time from first dispatch through last decision in each workload.

Streaming usage was requested for measurement. OpenInline can stop a response before the server returns usage. Only 19,948 of the 26,022 requests returned token receipts. The token columns sum those receipts only. Receipt coverage varies sharply by model. Do not divide those totals by elapsed time to compare model speed.

### Go

Use the [512-gap reconstruction and frozen v2 checks](../heldout/behavior/README.md). Run the full panel, then the 107 graded cases in reverse order and again in the original order, at 128 tokens. Keep the full panel for latency. Require the same insertion across all three attempts and use its median time for deadline counts. Equivalent Go tokens and behaviorally valid alternatives count. A frozen score remains incomplete if any answer is ungraded. We used the following supplemental checks to finish the comparison, keeping the frozen inputs and scores unchanged. The older 7B Q4 checkpoint is a control for the version change.

The frozen grader covered 1,377 of 1,391 configuration and case pairs. Ten distinct answers accounted for 14 unresolved pairs. In [go.json](go.json), `frozenPasses` counts confirmed passes before review, `frozenUnresolved` counts ungraded cases and `scopeChecks` records each supplemental case ID and outcome. The displayed scores include these checks. They preserve the original assertions but were prepared after seeing the answers.

- Gaps 55, 236 and 267 needed a field or enclosing conditional. Gap 495 needed the original strings import. The alternative in gap 267 retained the ignored target names and passed both checks, adding one pass to the 7B Q8 base.
- Gaps 98 and 109 needed the original message and status constants. The proposed code failed the sentinel error or conditional error-handling checks.
- Two gap 361 answers used a nonexistent field. The compiler rejected both with the pinned metrics structure. The reference compiled and an invalid control failed.

For each behavioral supplement we verified the reference and a failing control. All remaining supplemental answers failed. The Go tables use all 107 cases, with no silent substitution of the reference. `sourceMatches` compares the literal 512 insertions, including whitespace. That measure is separate from behavioral correctness.

### Java

Reuse the 512 hash-selected edits from the [earlier Java comparison](../languages/java-fim.json). Check exact insertions, useful prefixes of at least six trimmed characters and syntax errors in the full file. A prefix must match the start of the reference and be shorter. Never run the original projects. Score the separate 160 small methods by executable behavior on fixed inputs, comparing each result with a reference and checking the queue task for mutation. We reviewed all distinct insertions before compiling for Java 17 and applied a 1.5 s execution limit. A compile error, exception, wrong answer or test timeout is a miss. One greatest common divisor test reached that limit in three configurations. All generation requests finished without errors. Both suites cap generation at 128 tokens.

### Markdown

Use a 24-token cap. The 600 cases include 72 natural English passages, 132 formatting gaps, 12 completed examples and 384 evidence probes. The latter share 24 fictional briefs. They include 192 supported answers and 192 situations in which any visible offer counts against the model. The 90 [public examples](../markdown/README.md) and 20 stress prompts were separate. The stress prompts include 12 numeric continuations and eight missing or conflicting facts. A numeric loop flag requires at least 15 identical consecutive digits.

One AI reviewer assessed usefulness after filtering, with model names hidden. A helpful partial suggestion counted. Silence, incompatible phrasing, repetition and unsupported facts earned no credit. Reuse a prior assessment only for the same prompt and identical visible answer. Across configurations, 821 of 864 natural writing responses and 813 of 1,080 public responses matched earlier assessments, including silence. We reviewed the remaining 310 responses as 198 distinct prompt and answer pairs. Factual flags are judgments about support in context. They can miss errors.

### VS Code

Use VS Code 1.148.0 with three fused models on one isolated server. Cycle through Go, Java and Markdown nine times, keeping all three models resident. Use 1.5B Q8 for all three, then 1.5B Q8 for Go with 7B Q4 for Java and Markdown, then 7B Q8 for all three. The first cycle loads the models. For the remaining eight cycles, time explicit trigger to recorded offer, excluding tab activation and paint. Confirm the target model, token budget, acceptance and undo. Test one longer Go completion in full and with partial acceptance, then interrupt three requests before text and three during streaming by typing. The 105 editor calls are separate from the language panels.

The tables omit prompts, generated code, training data and private source records. The [Go reconstruction](../heldout/behavior/README.md) and public Markdown examples can be rerun independently. The Java and 600-case Markdown inputs are local, so the aggregate files alone cannot reproduce the full run.
