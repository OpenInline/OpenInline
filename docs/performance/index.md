# Performance

Start with a model that fits your machine. Then compare how often it returns a useful suggestion **before you start typing again**. If you're already running OpenInline, [measure it in VS Code](measure.md) or [check why a suggestion didn't appear](measure.md#recent-activity).

[Watch a Go log reader take shape in VS Code](#watch-openinline-in-action) · 1:05

## Choose a model

| Language | Start with | Other options |
| --- | --- | --- |
| [Go](go-fim.md) | Go FIM 1.5B 8-bit | Keep 1.5B Base if you already use it. Try 7B 4-bit for more correct completions by 300 ms. |
| [Java](java-fim.md) | Java FIM 1.5B 8-bit | 7B 4-bit matched more edits and used about 6 GB. |
| [Rust](rust-fim.md) | Rust FIM 1.5B 8-bit | 7B 4-bit restored eight more edits overall and two more within 250 ms. |
| [TypeScript and TSX](typescript-fim.md) | TypeScript FIM 1.5B 8-bit | 7B 4-bit restored nine more edits within 250 ms. It also passed 22 more function tests. |
| [Markdown](markdown.md) | Markdown FIM 1.5B 8-bit | 7B 8-bit made fewer unsupported suggestions. Check facts before accepting. |
| [Mixed](../models/index.md) | Qwen2.5-Coder 1.5B Base | On Apple silicon, [share one base across languages](#profile-switching). |

These models run on Apple silicon with oMLX. [Compare servers and memory needs](../providers/index.md#how-much-memory-do-i-need) or [choose a model by language](../configuration/models.md#choose-a-model-by-language).

For hosted inference, [compare GPT and Claude on speed, quality and estimated API cost](hosted.md).

## Benchmark highlights

We tested with oMLX 0.8.5 on an M5 Ultra Mac Studio. Rust and TypeScript used OpenInline [0.13.0](https://github.com/OpenInline/OpenInline/commit/e4f2d1032cb981400155c2d8cc4b44c1f62fa6da). Go, Java and Markdown used [0.11.0](https://github.com/OpenInline/OpenInline/commit/7644123fe6d8d316a00c2440c6c2c662bc500650). Each language has a different test. The OpenInline models in these charts have the tuning built in. **Base** means unadapted Qwen2.5-Coder. Q4 and Q8 mean 4-bit and 8-bit weights.

=== "Go"

    **Correct within 250 ms** · Higher is better

    | Model | Correct out of 107 | Median wait |
    | --- | ---: | ---: |
    | 1.5B Base Q8 | <meter aria-hidden="true" max="107" value="48"></meter> 48 | 91.3 ms |
    | 1.5B Go Q8 | <meter aria-hidden="true" max="107" value="47"></meter> 47 | 82.7 ms |
    | 7B Base Q4 | <meter aria-hidden="true" max="107" value="28"></meter> 28 | 228.5 ms |
    | 7B Go Q4 | <meter aria-hidden="true" max="107" value="41"></meter> 41 | 216.3 ms |

    On 512 requests, Go 1.5B Q8 cut the 95th percentile from 457 to 155 ms. It passed one fewer behavioral check than its base. At 300 ms, Go 7B Q4 led with 58 correct suggestions.

    [Go results and deadlines](go-fim.md#fresh-requests) · Go FIM v0.3.0

=== "Java"

    **Median wait for a fresh completion** · Shorter is faster

    | Model | Median wait | Peak memory |
    | --- | ---: | ---: |
    | 1.5B Java Q8 | <meter aria-hidden="true" max="250" value="78.0"></meter> 78.0 ms | 3.26 GB |
    | 7B Java Q4 | <meter aria-hidden="true" max="250" value="185.0"></meter> 185.0 ms | 5.87 GB |
    | 7B Java Q8 | <meter aria-hidden="true" max="250" value="230.1"></meter> 230.1 ms | 9.65 GB |

    7B 8-bit matched 216 original edits out of 512. On 160 separate executable tasks, 7B 4-bit passed 147 and 7B 8-bit passed 146.

    [Java timings and executable tests](java-fim.md) · Java FIM v0.1.0

=== "Rust"

    **Median wait for a fresh completion** · Shorter is faster

    | Model | Median wait | Peak memory |
    | --- | ---: | ---: |
    | 1.5B Rust Q4 | <meter aria-hidden="true" max="300" value="78.9"></meter> 78.9 ms | 2.59 GB |
    | 1.5B Rust Q8 | <meter aria-hidden="true" max="300" value="86.1"></meter> 86.1 ms | 3.31 GB |
    | 7B Rust Q4 | <meter aria-hidden="true" max="300" value="208.9"></meter> 208.9 ms | 5.88 GB |
    | 7B Rust Q8 | <meter aria-hidden="true" max="300" value="263.7"></meter> 263.7 ms | 9.66 GB |

    Both 7B models restored 50 of 240 original edits. The 4-bit model finished 44 of those matches within 250 ms. The 8-bit model finished 29 and stayed silent more often when the code was already complete.

    [Rust timings and executable tests](rust-fim.md) · Rust FIM v0.1.0

=== "TypeScript"

    **Functions passing tests** · Higher is better

    | Model | Passed out of 160 | Median wait |
    | --- | ---: | ---: |
    | 1.5B Base Q8 | <meter aria-hidden="true" max="160" value="66"></meter> 66 | 83.7 ms |
    | 1.5B TypeScript Q8 | <meter aria-hidden="true" max="160" value="81"></meter> 81 | 77.0 ms |
    | 7B Base Q4 | <meter aria-hidden="true" max="160" value="92"></meter> 92 | 181.1 ms |
    | 7B TypeScript Q4 | <meter aria-hidden="true" max="160" value="103"></meter> 103 | 174.4 ms |

    The function tests include 40 TSX tasks. Median waits cover 512 separate edits. At 150 ms, TypeScript 1.5B Q8 restored 150 edits. At 250 ms, TypeScript 7B Q4 led with 163.

    [TypeScript and TSX results](typescript-fim.md) · TypeScript FIM v0.1.0

=== "Markdown"

    **Useful suggestions on English writing prompts** · Higher is better

    | Model | Useful out of 72 | Factual flags |
    | --- | ---: | ---: |
    | 1.5B Base Q8 | <meter aria-hidden="true" max="72" value="28"></meter> 28 | 18 |
    | 1.5B Markdown Q8 | <meter aria-hidden="true" max="72" value="35"></meter> 35 | 14 |
    | 7B Markdown Q4 | <meter aria-hidden="true" max="72" value="46"></meter> 46 | 13 |
    | 7B Markdown Q8 | <meter aria-hidden="true" max="72" value="50"></meter> 50 | 11 |

    An AI reviewer judged the visible text without model labels. Useful partial suggestions counted. In a separate test, 7B 8-bit still offered text on 57 of 192 prompts without enough evidence.

    [Writing quality and limitations](markdown.md#writing-quality) · Markdown FIM v0.2.0

## Watch OpenInline in action

Build LogLens, a Go tool that prints errors from a build log with their line numbers. The demo starts with a [session goal](../configuration/guidance.md#session-goal) and uses [preview-first acceptance](../configuration/behavior.md#accept-a-portion) to keep useful parts of longer suggestions.

<video class="loglens" controls playsinline preload="none" width="1920" height="1152" aria-label="Building LogLens in VS Code with a session goal and partial acceptance" poster="../assets/loglens-poster.png" src="../assets/loglens.mp4">
  <a href="../assets/loglens.mp4">Download the LogLens recording</a>
</video>

[Open the video](../assets/loglens.mp4) · MP4 · 1:05 · 1.8 MB · No audio

A script simulated typing and chose which suggestions to accept, edit or dismiss in VS Code. OpenInline 0.12.0 generated suggestions live on a Mac Studio using **Go FIM v0.3.0 7B 4-bit** and oMLX 0.8.5.

<details markdown="1">
<summary>What happens in the demo</summary>

- **0:00** · Set a goal for an empty Go file, then start typing.
- **0:19** · Accept the function header and scanner setup in parts, then dismiss the rest with ++esc++.
- **0:28** · Keep the loop and line counter, then trim whitespace before checking each line.
- **0:34** · Accept the condition with ++tab++ and add a space after `ERROR` so `ERRORS` won't match.
- **0:38** · Accept the formatted output, then add `Line` before the number.
- **0:55** · Run `go run . < build.log`. LogLens finds two errors in six lines and ignores a warning that mentions `ERROR`.

</details>

[Compare the same task with and without a session goal](../configuration/guidance.md#with-and-without-a-session-goal).

## Switching languages in VS Code

### One base with five adapters { #profile-switching }

For several languages on Apple silicon, we recommend [oMLX 0.8.8 profiles](../providers/omlx.md#language-profiles). Start with **1.5B 8-bit** for short waits or **7B 4-bit** if you have more memory. For one specialty, a fused model is simpler and was faster once loaded.

We switched between Go, Markdown, Java, Rust, TypeScript and the unadapted base for Python. Profiles loaded the base once. The separate setup kept all five fused models and the base in memory.

| Qwen2.5-Coder | Profiles peak | Separate peak | Profiles median | Separate median |
| --- | ---: | ---: | ---: | ---: |
| 1.5B 4-bit | 1.71 GiB | 6.49 GiB | 31.5 ms | 22.6 ms |
| 1.5B 8-bit | 2.43 GiB | 10.83 GiB | 32.4 ms | 25.4 ms |
| 7B 4-bit | 5.21 GiB | 25.71 GiB | 45.8 ms | 40.6 ms |
| 7B 8-bit | 8.75 GiB | 46.96 GiB | 62.3 ms | 56.8 ms |

Profiles used **74–81% less peak server memory** in this six-route comparison. Once warm, they took **5–9 ms longer** at the median. You’ll save less if you normally keep fewer models loaded. Allow extra memory for macOS, VS Code, longer prompts and server caching.

<details markdown="1">
<summary>What changed in the suggestions?</summary>

We compared the text OpenInline would offer with one reference answer per gap. Different wording and equivalent code can both miss this check.

| Base | Profiles matching / 225 | Fused setup matching / 225 |
| --- | ---: | ---: |
| 1.5B 4-bit | 126 | 134 |
| 1.5B 8-bit | 134 | 135 |
| 7B 4-bit | 150 | 149 |
| 7B 8-bit | 147 | 148 |

The 1.5B 8-bit profiles matched eight more references than 1.5B 4-bit for less than 1 ms of additional median wait. These short examples include 72 Markdown gaps and only 12 Go gaps. The profile and fused packages can produce different answers even when they use the same adapter release. Use the individual language benchmarks to judge performance on larger tasks.

</details>

<details markdown="1">
<summary>How we measured profiles</summary>

We used OpenInline 0.13.0 and the [official oMLX 0.8.8 Mac app](https://github.com/jundot/omlx/releases/tag/v0.8.8) on an M5 Ultra Mac Studio with 256 GB of memory. We tested MLX Community Qwen2.5-Coder Base with Go v0.4.0 (1.5B) or v0.3.0 (7B), Markdown and Java v0.2.0, and Rust and TypeScript v0.1.0.

Each setup received the same 225 short prompts after one warmup per route. Times include local streaming and OpenInline’s filtering through the final offer or silence. They exclude VS Code rendering and typing delay. We used temperature zero, four available slots, one request at a time, and no server prompt cache or burst decoding. Peak memory includes loading.

All 900 profile decisions matched the same adapters loaded on separate copies of the base. In fresh VS Code profiles we verified 56 Tab acceptances and eight cancellations. See [the complete comparison and verification steps](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/release-0.13/profiles.md).

</details>

### Separate models in OpenInline 0.11.0

[Assign a model per language](../configuration/models.md#choose-a-model-by-language) to use separate standalone models on one oMLX server. Each model loaded once. Allow memory for VS Code, macOS and your other apps in addition to the server peaks.

| Models | Peak | First use | Warm median | Warm P95 |
| --- | ---: | ---: | ---: | ---: |
| All 1.5B Q8 | 6.10 GB | 0.90–0.97 s | 37.7 ms | 44.2 ms |
| 1.5B Q8 Go, 7B Q4 Java and Markdown | 11.50 GB | 0.97–1.14 s | 61.9 ms | 72.7 ms |
| All 7B Q8 | 25.52 GB | 1.51–1.65 s | 64.9 ms | 91.8 ms |

This OpenInline 0.11.0 test used three short examples in Go, Java and Markdown. First use includes the model load. Warm timings cover 24 subsequent triggers per setup, from the command to the extension’s offer. They exclude tab activation and rendering. These short examples measure routing and first use. Use the language tables for typical waits on longer prompts.

All 81 switching requests used the expected model and token limit. We accepted and undid each insertion, including 18 through the Tab key. We also accepted one word of a longer Go suggestion in each setup. Typing interrupted nine Go requests before text arrived and nine more during streaming. No stale text was inserted.

For the OpenInline 0.13.0 comparison with Go, Rust and Markdown, see [switching to Rust in VS Code](rust-fim.md#switching-to-rust-in-vs-code).

## Explore further

- **First request is slow.** Check [model loading and warm-up](measure.md#tune-one-thing-at-a-time).
- **Switching tabs or accepting part of a suggestion.** See [when OpenInline can reuse work](reuse.md).
- **Choosing an extension.** [Compare four VS Code providers](extensions.md) on the same Go edits.
- **Comparing older releases or servers.** Find [earlier tests, settings and source data](results.md).

<script>
  // Older versions of the extension linked directly to dashboard headings here.
  const dashboardSections = [
    "recent-activity", "definition-lookups", "compare-models-and-languages",
    "reuse-and-partial-edits", "manage-session-statistics", "read-the-dashboard",
    "estimate-session-cost", "tune-one-thing-at-a-time", "context-and-reuse"
  ];
  if (location.hash === "#understand-latency") {
    location.replace("measure/");
  } else if (location.hash === "#benchmark-results") {
    location.replace("#benchmark-highlights");
  } else if (dashboardSections.includes(location.hash.slice(1))) {
    location.replace("measure/" + location.hash);
  }
</script>
