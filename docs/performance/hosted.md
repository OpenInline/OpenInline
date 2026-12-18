# Hosted models

**Luna Fast** had the shortest median wait over HTTPS. **Sol 6.2 Fast** delivered the most correct Go repository edits within half a second. **Terra Fast** gave the highest Markdown score and cost less than half as much as Sol on the same set of requests.

Hosted requests can include unsaved edits. For offline use, see the [local comparison](index.md#choose-a-model).

[Set up OpenAI Responses](../providers/responses.md) · [Set up Anthropic Messages](../providers/anthropic.md) · [View token prices](measure.md#estimate-session-cost)

## Choosing a model

- **Frequent completions.** Start with Luna Fast for short waits or Haiku 5.5 for the lowest measured cost. Luna solved more of the repository gaps and delivered 103 useful Markdown suggestions within 500 ms, compared with 39 for Haiku.
- **Go.** Sol 6.2 Fast and Sonnet 5.5 were one correct edit apart on repository code. Sol usually responded in under half a second. Sonnet took about a second, so it’s better suited to manual requests. On short, self-contained functions, Terra Fast also did well.
- **Markdown.** Terra Fast and Sol 6.2 Fast were one useful suggestion apart. Sol delivered 38 more within half a second. Among Claude models, Haiku 4.5 was quickest on Markdown and Sonnet 5.5 did best with [32 tokens](#claude-follow-ups).

## Speed, quality and cost

We tested each model on the same 373 prompts over HTTPS with a preview build of OpenInline 0.13.0. **By 500 ms** counts correct or useful suggestions within half a second. About 5% of attempts took longer than the **p95** time.

<div class="hosted-results" markdown="1">

=== "Go edits"

    **107 gaps in existing Go repositories**

    | Model | Correct | By 500 ms | Median | p95 |
    | --- | ---: | ---: | ---: | ---: |
    | Luna Fast | <meter aria-hidden="true" max="107" value="52"></meter> 52 | 42 | 377 ms | 738 ms |
    | Terra Fast | <meter aria-hidden="true" max="107" value="84"></meter> 84 | 31 | 521 ms | 904 ms |
    | Sol 6.2 Fast | <meter aria-hidden="true" max="107" value="91"></meter> 91 | 55 | 478 ms | 704 ms |
    | Haiku 4.5 | <meter aria-hidden="true" max="107" value="44"></meter> 44 | 10 | 564 ms | 1,027 ms |
    | Haiku 5.5 | <meter aria-hidden="true" max="107" value="46"></meter> 46 | 18 | 594 ms | 1,081 ms |
    | Sonnet 5.5 | <meter aria-hidden="true" max="107" value="90"></meter> 90 | 1 | 1,034 ms | 1,687 ms |

=== "Go functions"

    **146 standalone Go functions**

    | Model | Correct | By 500 ms | Median | p95 |
    | --- | ---: | ---: | ---: | ---: |
    | Luna Fast | <meter aria-hidden="true" max="146" value="134"></meter> 134 | 129 | 293 ms | 480 ms |
    | Terra Fast | <meter aria-hidden="true" max="146" value="145"></meter> 145 | 90 | 480 ms | 922 ms |
    | Sol 6.2 Fast | <meter aria-hidden="true" max="146" value="144"></meter> 144 | 122 | 428 ms | 787 ms |
    | Haiku 4.5 | <meter aria-hidden="true" max="146" value="136"></meter> 136 | 113 | 430 ms | 644 ms |
    | Haiku 5.5 | <meter aria-hidden="true" max="146" value="132"></meter> 132 | 63 | 524 ms | 1,057 ms |
    | Sonnet 5.5 | <meter aria-hidden="true" max="146" value="144"></meter> 144 | 9 | 829 ms | 1,519 ms |

=== "Markdown"

    **120 writing prompts**

    | Model | Useful | By 500 ms | Median | p95 |
    | --- | ---: | ---: | ---: | ---: |
    | Luna Fast | <meter aria-hidden="true" max="120" value="105"></meter> 105 | 103 | 304 ms | 443 ms |
    | Terra Fast | <meter aria-hidden="true" max="120" value="118"></meter> 118 | 68 | 471 ms | 706 ms |
    | Sol 6.2 Fast | <meter aria-hidden="true" max="120" value="117"></meter> 117 | 106 | 419 ms | 529 ms |
    | Haiku 4.5 | <meter aria-hidden="true" max="120" value="99"></meter> 99 | 92 | 389 ms | 576 ms |
    | Haiku 5.5 | <meter aria-hidden="true" max="120" value="91"></meter> 91 | 39 | 515 ms | 848 ms |
    | Sonnet 5.5 | <meter aria-hidden="true" max="120" value="100"></meter> 100 | 7 | 860 ms | 1,411 ms |

### Estimated cost (USD) { #estimated-cost }

All six models returned usage receipts for the same **314 prompts** across 95 Go edits, 145 Go functions and 74 Markdown suggestions. Estimates exclude credits and discounts.

| Model | Total | Go edits | Functions | Markdown |
| --- | ---: | ---: | ---: | ---: |
| Luna Fast | $0.033 | $0.019 | $0.011 | $0.003 |
| Terra Fast | $0.298 | $0.155 | $0.115 | $0.028 |
| Sol 6.2 Fast | $0.660 | $0.375 | $0.230 | $0.056 |
| Haiku 4.5 | $0.227 | $0.144 | $0.069 | $0.015 |
| Haiku 5.5 | $0.029 | $0.019 | $0.008 | $0.002 |
| Sonnet 5.5 | $0.560 | $0.364 | $0.155 | $0.041 |

</div>

We rounded each amount to the nearest $0.001, so the columns may not add up exactly. OpenInline sometimes stops reading once it has a suggestion, so the provider may bill more than the [dashboard estimate](measure.md#estimate-session-cost).

## Does a persistent connection help?

Try [WebSocket mode](../providers/responses.md#persistent-connections) for frequent Terra or Sol requests. Terra’s correct repository edits within 500 ms rose from 31 to 57. Luna showed a smaller benefit on Go and none on the Markdown median. The table shows **HTTPS → WebSocket** on the same prompts, including connection setup.

| Configuration | Go median (ms) | Correct by 500 ms /107 | Markdown median (ms) | Useful by 500 ms /120 |
| --- | ---: | ---: | ---: | ---: |
| Luna Fast | 377 → 354 | 42 → 44 | 304 → 309 | 103 → 100 |
| Terra Fast | 521 → 470 | 31 → 57 | 471 → 425 | 68 → 77 |
| Sol 6.2 Fast | 478 → 430 | 55 → 68 | 419 → 374 | 106 → 108 |

All 1,119 WebSocket attempts used the requested transport. Of those, 1,055 reused a connection. Two Sol requests timed out and both connections recovered on the next attempt. HTTPS also reused connections. With long pauses or frequent cancellations, the next handshake can outweigh the savings.

## Claude follow-ups

For writing, try setting `openInline.markdownMaxTokens` to **32**. On the same 120 prompts, the larger allowance helped both models overall. Some previously useful answers got worse. The default remains 24.

| Model | Useful at 24 → 32 | Median (ms) | Gained | Lost |
| --- | ---: | ---: | ---: | ---: |
| Haiku 5.5 | 91 → 94 | 515 → 505 | 7 | 4 |
| Sonnet 5.5 | 100 → 106 | 860 → 862 | 8 | 2 |

Haiku 4.5 often wraps Go code in Markdown fences. OpenInline now [removes complete code wrappers](../providers/responses.md#cleaning-up-code-suggestions). Its repository score rose from 9 to 44 across runs. Service conditions and model outputs also varied, so the full difference cannot be attributed to filtering alone.

## Method and limits

[Aggregate measurements and token counts](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/hosted) · December 18, 2026 · Node 22 on an M5 Ultra Mac Studio, with remote inference.

- **Go** used only the [107 frozen repository gaps](go-fim.md) and 146 HumanEval-X functions with validated controls. Equivalent implementations can pass. We capped generation at 128 tokens.
- **Markdown** used [120 writing cases](https://github.com/OpenInline/OpenInline/tree/430a8a8ceedc0590f2d0352a05335f406467f12d/benchmarks/markdown). A model reviewer assessed alternatives without provider labels for fit, formatting, completeness and factual support. Usefulness is a judgment, not a human acceptance rate.
- **Timing** runs from dispatch through filtering in the packaged generation code. It excludes typing delay, cache hits in the editor and rendering. We used up to three concurrent calls per model on Go and two on Markdown, alternating which transport or token cap went first. Each request was independent.
- **Failures** count as misses, including suppressed suggestions. Across 3,597 attempts, the two WebSocket timeouts and one invalid Sonnet response were the only request errors. The timeout was three seconds. We did not retry failed requests. The [dashboard](measure.md#estimate-session-cost) marked costs as partial and matched our calculation for all 3,419 receipts.
- **Build.** The [measured package](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/hosted#openinline-0130) predates the final filtering, cancellation and accounting fixes. The scores reflect the original live attempts.
- **Interpretation.** Service load, provider caching and sampling can change results. Treat small differences cautiously. Check [your own editor timings](measure.md) before choosing a paid tier.

## Earlier comparisons

<details markdown="1">
<summary>0.12.0 experiments with Standard, Fast, Ultrafast and Opus</summary>

These December 18 runs used [OpenInline 0.12.0](https://github.com/OpenInline/OpenInline/commit/430a8a8ceedc0590f2d0352a05335f406467f12d) with test adapters, before the new code cleanup. They used an eight-second timeout, 512 repository gaps and 164 functions for timing, with the same graded subsets and 120 writing cases. Compare rows within this experiment. Its timing and cost samples differ from 0.13.0.

| Model | Go /107 · ms | Functions /146 · ms | Markdown /120 · ms | Estimated USD¹ |
| --- | ---: | ---: | ---: | ---: |
| Luna Standard | 45 · 479 | 121 · 503 | 105 · 627 | $0.075 |
| Luna Fast | 50 · 318 | 137 · 287 | 103 · 270 | $0.151 |
| Terra Standard | 85 · 956 | 143 · 1,365 | 117 · 1,079 | $0.739 |
| Terra Fast | 84 · 543 | 143 · 493 | 118 · 487 | $1.471 |
| Sol 6.2 Standard | 88 · 834 | 146 · 777 | 116 · 767 | $1.445 |
| Sol 6.2 Fast | 89 · 470 | 146 · 430 | 118 · 403 | $2.892 |
| Sol 6.2 Ultrafast | 87 · 508 | 145 · 470 | 117 · 483 | $4.349 |
| Sol 6.1 Standard | 85 · 1,114 | 143 · 1,142 | 108 · 1,112 | $1.512 |
| Sol 6.1 Fast | 86 · 840 | 144 · 812 | 108 · 772 | $3.029 |
| Sol 6.1 Ultrafast | 88 · 498 | 143 · 473 | 109 · 494 | $9.028 |
| Haiku 4.5 | 9 · 498 | 59 · 384 | 100 · 347 | $0.859 |
| Haiku 5.5 | 43 · 607 | 131 · 515 | 85 · 478 | $0.109 |
| Sonnet 5.5 | 88 · 882 | 144 · 695 | 107 · 772 | $2.127 |

¹ **Same 769 requests per row.** Of 796 first attempts, 769 had usage receipts across all full comparisons, including the Terra Fast control rerun. We applied [public token rates](measure.md#estimate-session-cost) to actual input, cache reads and writes, and output including reasoning. Sol 6.2 Ultrafast uses the promotional rate. These are estimates before credits and discounts. The harness continued reading for receipts after local stops. In normal use, cancellation, cache hits and typing speed change spend.

**Results within 500 ms and 95th percentile waits**

| Model | Go /107 | Markdown /120 | Go p95 | Markdown p95 |
| --- | ---: | ---: | ---: | ---: |
| Luna Standard | 24 | 35 | 4,361 | 2,303 |
| Luna Fast | 48 | 100 | 636 | 400 |
| Terra Standard | 0 | 0 | 2,010 | 1,484 |
| Terra Fast | 18 | 65 | 1,062 | 807 |
| Sol 6.2 Standard | 0 | 0 | 1,283 | 1,129 |
| Sol 6.2 Fast | 52 | 106 | 683 | 546 |
| Sol 6.2 Ultrafast | 42 | 64 | 879 | 757 |
| Sol 6.1 Standard | 0 | 0 | 3,016 | 1,968 |
| Sol 6.1 Fast | 0 | 0 | 2,113 | 1,312 |
| Sol 6.1 Ultrafast | 51 | 62 | 1,040 | 1,485 |
| Haiku 4.5 | 6 | 96 | 1,219 | 459 |
| Haiku 5.5 | 6 | 55 | 1,195 | 861 |
| Sonnet 5.5 | 2 | 13 | 1,556 | 1,327 |

**Claude experiments**

**Opus 5.5 Fast** ran on a smaller matched sample. Its 72 requests cost an estimated $0.629 versus $0.154 for Sonnet 5.5. Opus was quicker, but Sonnet passed more cases. We did not test Standard Opus.

| Model | Go /32 · ms | Functions /16 · ms | Markdown /24 · ms |
| --- | ---: | ---: | ---: |
| Opus 5.5 Fast | 22 · 671 | 14 · 508 | 20 · 463 |
| Sonnet 5.5 | 27 · 873 | 16 · 677 | 21 · 782 |

**Markdown length.** With the original prompt at 24, 32 and 48 tokens, Haiku 5.5 scored 86, 97 and 98 of 120 in a separate run. Sonnet 5.5 scored 106, 109 and 110. Try `openInline.markdownMaxTokens` at 32 before raising it further.

**Haiku 4.5 formatting.** It often put code inside Markdown fences. Starting an assistant reply with existing code raised Go scores to 47/107 and 124/146, but lowered Markdown to 79/120. That experiment stayed in the harness. The extension instead [cleans up complete code wrappers](../providers/responses.md#cleaning-up-code-suggestions). In a targeted offline check across providers, 128 of 184 previously failing Go insertions with matching graded repairs passed after cleanup. These were known problem cases. They cannot predict the gain on new files.

**Earlier WebSocket comparison**

We tested [WebSocket mode](../providers/responses.md#persistent-connections) with fresh paired requests. Median waits below are in milliseconds, with HTTPS first. Repeated use saved tens of milliseconds. An initial handshake or reconnect can erase that gain.

| Configuration | Go median | Correct by 500 ms /107 | Markdown median | Useful by 500 ms /120 |
| --- | ---: | ---: | ---: | ---: |
| Sol 6.2 Fast | 462 → 427 | 53 → 66 | 416 → 399 | 105 → 111 |
| Sol 6.2 Ultrafast | 515 → 465 | 45 → 53 | 504 → 429 | 57 → 81 |
| Terra Fast | 511 → 469 | 37 → 50 | 486 → 456 | 68 → 80 |

The original HTTPS reader often closed the connection at the terminal event. In a follow-up that let HTTPS reuse connections, the median paired WebSocket saving for Sol Fast was 45 ms on Go and 55 ms on Markdown. Across the primary study and repeats, three Terra WebSocket requests and one Sol HTTPS request timed out. Subsequent calls recovered. Quality varied by at most one pass on each first-attempt panel. Estimated cost differed by less than $0.002 per matched set of 1,027 calls.

</details>
