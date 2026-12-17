# Performance

Start with a model that fits your machine. Then compare how often it returns a useful suggestion **before you start typing again**. If you're already running OpenInline, [measure it in VS Code](measure.md) or [check why a suggestion didn't appear](measure.md#recent-activity).

## Choose a model

| Language | Start with | Other options |
| --- | --- | --- |
| [Go](go-fim.md) | Go FIM 1.5B 8-bit | Try 7B 4-bit if you can wait 300–400 ms. |
| [Java](java-fim.md) | Java FIM 1.5B 8-bit | 7B 4-bit matched more edits and used about 6 GB. |
| [Markdown](markdown.md) | Markdown FIM 1.5B 8-bit | Compare 7B for longer prose. Check numbers and claims before accepting. |
| [Mixed](../models/index.md) | Qwen2.5-Coder 1.5B Base | Override the model for individual languages. |

These models run on Apple silicon with oMLX. [Compare servers and memory needs](../providers/index.md#how-much-memory-do-i-need) or [choose a model by language](../configuration/models.md#choose-a-model-by-language).

## Benchmark highlights

!!! note "OpenInline 0.11.0 · Release comparison pending"
    The next run will compare the upcoming Go FIM v0.3.0 models, Java FIM v0.1.0 and Markdown FIM v0.2.0 with their bases. The charts below show earlier runs.

=== "Go"

    **Correct within 250 ms** · Higher is better

    | Model | Correct out of 107 | Median wait |
    | --- | --- | ---: |
    | 1.5B Base Q8 | <meter aria-hidden="true" max="107" value="48"></meter> 48 | 91.3 ms |
    | 1.5B Go Q8 | <meter aria-hidden="true" max="107" value="55"></meter> 55 | 81.1 ms |
    | 7B Base Q4 | <meter aria-hidden="true" max="107" value="31"></meter> 31 | 228.7 ms |
    | 7B Go Q4 | <meter aria-hidden="true" max="107" value="42"></meter> 42 | 214.9 ms |

    Go FIM 1.5B led at 250 ms. With more time, Go FIM 7B passed 65 cases overall. We timed all 512 requests outside VS Code and graded 107, including alternative solutions.

    [Go results and deadlines](go-fim.md#fresh-requests) · OpenInline 0.8.1 · Go FIM 1.5B v0.1.0 and 7B v0.1.0-rc1

=== "Java"

    **Median wait for a fresh completion** · Shorter is faster

    | Model | Median wait | Peak memory |
    | --- | --- | ---: |
    | 1.5B Java Q8 | <meter aria-hidden="true" max="250" value="78.1"></meter> 78.1 ms | 3.29 GB |
    | 7B Java Q4 | <meter aria-hidden="true" max="250" value="184.4"></meter> 184.4 ms | 5.87 GB |
    | 7B Java Q8 | <meter aria-hidden="true" max="250" value="229.3"></meter> 229.3 ms | 9.66 GB |

    We timed 512 requests outside VS Code and measured peak server memory. The 7B 8-bit model matched the most original edits among the standalone builds. On 160 separate executable tasks, the two 7B builds differed by one passing solution.

    [Java timings and executable tests](java-fim.md) · OpenInline 0.11.0 preview · Java FIM v0.1.0

=== "Markdown"

    **Useful suggestions on English writing prompts** · Higher is better

    | Model | Useful out of 108 | Factual errors |
    | --- | --- | ---: |
    | 1.5B Base Q8 | <meter aria-hidden="true" max="108" value="45"></meter> 45 | 25 |
    | 1.5B Markdown Q8 | <meter aria-hidden="true" max="108" value="54"></meter> 54 | 26 |
    | 7B Base + Markdown LoRA | <meter aria-hidden="true" max="108" value="69"></meter> 69 | 18 |

    An AI reviewer graded anonymized suggestions in context. Useful partial answers counted. Even the strongest model here suggested unsupported facts.

    [Earlier writing results and examples](markdown.md#writing-quality-across-both-sizes) · OpenInline 0.10.0 · Markdown FIM v0.1.0-rc1

All three studies used oMLX 0.8.5 on an M5 Ultra Mac Studio. **Q4** and **Q8** mean 4-bit and 8-bit weights. **Base** means unadapted Qwen2.5-Coder. Compare models within each study. The prompts, scoring rules and timing boundaries differ across languages.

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
  if (location.hash === "#benchmark-results") {
    location.replace("#benchmark-highlights");
  } else if (dashboardSections.includes(location.hash.slice(1))) {
    location.replace("measure/" + location.hash);
  }
</script>
