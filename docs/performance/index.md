# Performance

Start with a model that fits your machine. Then compare how often it returns a useful suggestion **before you start typing again**. If you're already running OpenInline, [measure it in VS Code](measure.md) or [check why a suggestion didn't appear](measure.md#recent-activity).

[Watch a Go log reader take shape in VS Code](#watch-openinline-in-action) · 1:50

## Choose a model

| Language | Start with | Other options |
| --- | --- | --- |
| [Go](go-fim.md) | Go FIM 1.5B 8-bit | Keep 1.5B Base if you already use it. Try 7B 4-bit for more correct completions by 300 ms. |
| [Java](java-fim.md) | Java FIM 1.5B 8-bit | 7B 4-bit matched more edits and used about 6 GB. |
| [Markdown](markdown.md) | Markdown FIM 1.5B 8-bit | 7B 8-bit made fewer unsupported suggestions. Check facts before accepting. |
| [Mixed](../models/index.md) | Qwen2.5-Coder 1.5B Base | Override the model for individual languages. |

These models run on Apple silicon with oMLX. [Compare servers and memory needs](../providers/index.md#how-much-memory-do-i-need) or [choose a model by language](../configuration/models.md#choose-a-model-by-language).

## Benchmark highlights

We used the published OpenInline [0.11.0](https://github.com/OpenInline/OpenInline/commit/7644123fe6d8d316a00c2440c6c2c662bc500650) completion code with oMLX 0.8.5 on an M5 Ultra Mac Studio. Each language has a different test. The OpenInline models in these charts have the tuning built in. **Base** means unadapted Qwen2.5-Coder. Q4 and Q8 mean 4-bit and 8-bit weights.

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

Follow LogLens from an empty Go file to a working command-line tool. See which suggestions get accepted with ++tab++, which need an edit and why others get dismissed with ++esc++.

<video class="loglens" controls playsinline preload="none" width="1920" height="1152" aria-label="Building LogLens in VS Code with OpenInline" poster="../assets/loglens-poster.png" src="../assets/loglens.mp4">
  <a href="../assets/loglens.mp4">Download the LogLens recording</a>
</video>

[Open the video](../assets/loglens.mp4) · MP4 · 1:50 · 2.8 MB · No audio

Typing was simulated in VS Code. OpenInline 0.11.0 generated suggestions live on the Mac with **Go FIM v0.3.0 7B 4-bit** and oMLX 0.8.5. The recording trims idle pauses and includes on-screen explanations.

<details markdown="1">
<summary>What happens in the demo</summary>

- **0:00** · Start with an empty Go file and accept completions for imports and the function header.
- **0:31** · Reject a call to an undefined helper. A later suggestion searches for `error` anywhere in the line. The log format requires an uppercase `ERROR` prefix followed by a space.
- **1:11** · Accept the read-error check, redirect the message to standard error and exit with a failure status.
- **1:26** · Accept both summary lines together. Dismiss a suggestion that would put an `if` statement outside `main`.
- **1:37** · Run `go run . < build.log`. LogLens finds two errors in six lines and ignores a warning that mentions `ERROR`.

</details>

## Switching languages in VS Code

[Assign a model per language](../configuration/models.md#choose-a-model-by-language) to use all three standalone models on one oMLX server. Each model loaded once. Allow memory for VS Code, macOS and your other apps in addition to the server peaks.

| Models | Peak | First use | Warm median | Warm P95 |
| --- | ---: | ---: | ---: | ---: |
| All 1.5B Q8 | 6.10 GB | 0.90–0.97 s | 37.7 ms | 44.2 ms |
| 1.5B Q8 Go, 7B Q4 Java and Markdown | 11.50 GB | 0.97–1.14 s | 61.9 ms | 72.7 ms |
| All 7B Q8 | 25.52 GB | 1.51–1.65 s | 64.9 ms | 91.8 ms |

We switched between the same three short examples in Go, Java and Markdown. First use includes the model load. Warm timings cover 24 subsequent triggers per setup, from the command to the extension’s offer. They exclude tab activation and rendering. These short examples measure routing and first use. Use the language tables for typical waits on longer prompts.

All 81 switching requests used the expected model and token limit. We accepted and undid each insertion, including 18 through the Tab key. We also accepted one word of a longer Go suggestion in each setup. Typing interrupted nine Go requests before text arrived and nine more during streaming. No stale text was inserted.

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
