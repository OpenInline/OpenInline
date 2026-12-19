# Rust completion benchmarks

Start with **Rust FIM 1.5B 8-bit** for quick suggestions. It restored 42 of 240 original edits, all within 250 ms. With about 6 GB available for oMLX, try **7B 4-bit**. It restored 50 edits and left more already-complete code alone.

Choose a standalone model or adapter from the [1.5B](https://huggingface.co/collections/OpenInline/openinline-rust-fim-15b-6b25f35f80608db6596c56a9) or [7B](https://huggingface.co/collections/OpenInline/openinline-rust-fim-7b-6b25f360ebf8f90a44a40815) collection. [Serve it with oMLX](../providers/omlx.md#rust-fim) or [llama.cpp](../providers/llama-cpp.md#rust-fim), then [assign it to Rust files](../configuration/languages.md#use-a-rust-model). The timings here apply to MLX on Apple silicon.

OpenInline [0.13.0](https://github.com/OpenInline/OpenInline/commit/e4f2d1032cb981400155c2d8cc4b44c1f62fa6da) · Rust FIM v0.1.0 · oMLX 0.8.5 · M5 Ultra Mac Studio. [Method and results](https://github.com/OpenInline/OpenInline/tree/main/benchmarks/release-0.13)

## How quickly do suggestions arrive?

We removed text at 240 positions in Rust code. **Exact** counts suggestions that restored the original text. **Prefix** counts shorter matches of at least six characters after trimming. **≤250 ms** counts only exact matches ready by that deadline. The timing columns include silent results.

**Base** is unadapted Qwen2.5-Coder. **+ LoRA** uses the Rust adapter with that base. **Fused** includes the tuning in the download. Q4 and Q8 refer to 4-bit and 8-bit weights.

| Model | Exact | Prefix | ≤250 ms | Median | P95 | Peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.5B Base Q8 | 31 | 4 | 31 | 102.9 ms | 463.4 ms | 3.30 GB |
| 1.5B Q8 + LoRA | 43 | 4 | 43 | 101.9 ms | 187.3 ms | 3.34 GB |
| 1.5B Fused Q8 | 42 | 4 | 42 | 86.1 ms | 159.2 ms | 3.31 GB |
| 1.5B Base Q4 | 27 | 4 | 27 | 98.3 ms | 394.9 ms | 2.54 GB |
| 1.5B Q4 + LoRA | 39 | 2 | 39 | 95.2 ms | 170.2 ms | 2.66 GB |
| 1.5B Fused Q4 | 42 | 2 | 42 | 78.9 ms | 138.6 ms | 2.59 GB |
| 7B Base Q8 | 41 | 4 | 25 | 293.4 ms | 1238.1 ms | 9.66 GB |
| 7B Q8 + LoRA | 49 | 4 | 26 | 283.0 ms | 531.2 ms | 9.85 GB |
| 7B Fused Q8 | 50 | 4 | 29 | 263.7 ms | 496.8 ms | 9.66 GB |
| 7B Base Q4 | 40 | 3 | 37 | 230.3 ms | 790.4 ms | 5.88 GB |
| 7B Q4 + LoRA | 51 | 2 | 38 | 227.2 ms | 396.1 ms | 6.07 GB |
| 7B Fused Q4 | 50 | 1 | 44 | 208.9 ms | 359.0 ms | 5.88 GB |

The two fused 1.5B models tied on exact matches. The 4-bit version used 0.72 GB less memory, while 8-bit avoided 28 more unnecessary suggestions. At 7B, the fused 4-bit model returned 15 more exact matches within 250 ms than the fused 8-bit model. Both restored 50 edits overall.

Already have the 7B Q4 base? Adding the separate LoRA restored 51 edits, one more than the fused model. Both passed 31 executable tasks. The fused model delivered six more exact matches within 250 ms.

<details markdown="1">
<summary>Exact matches by deadline</summary>

Each column counts the original edits restored by that time, out of 240. The same completion can appear in several columns. [All nine deadlines](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/release-0.13/rust.json) are available in the aggregate results.

| Model | 100 ms | 200 ms | 250 ms | 300 ms | 500 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.5B Base Q8 | 28 | 31 | 31 | 31 | 31 |
| 1.5B Q8 + LoRA | 29 | 43 | 43 | 43 | 43 |
| 1.5B Fused Q8 | 38 | 42 | 42 | 42 | 42 |
| 1.5B Base Q4 | 27 | 27 | 27 | 27 | 27 |
| 1.5B Q4 + LoRA | 30 | 39 | 39 | 39 | 39 |
| 1.5B Fused Q4 | 38 | 42 | 42 | 42 | 42 |
| 7B Base Q8 | 0 | 14 | 25 | 36 | 41 |
| 7B Q8 + LoRA | 0 | 13 | 26 | 37 | 49 |
| 7B Fused Q8 | 0 | 16 | 29 | 43 | 50 |
| 7B Base Q4 | 0 | 21 | 37 | 40 | 40 |
| 7B Q4 + LoRA | 1 | 21 | 38 | 47 | 51 |
| 7B Fused Q4 | 1 | 28 | 44 | 47 | 50 |

</details>

## When should the model stay silent?

**All 12 configurations offered text on all 80 prompts missing a required fact.** Check suggested names and values against the actual API. The models were better at recognizing when existing code needed no edit. For example, at 7B the fused 4-bit model left 207 of 240 intact positions alone, up from 133 with the same-size 4-bit base.

- **Evidence** counts exact matches when the answer appeared before or after the cursor.
- **Intact** counts empty results where the file already had the necessary code.
- **Passed** counts solutions that passed the assertions on 39 separate [Rust tasks](https://github.com/OpenInline/OpenInline/blob/main/benchmarks/preview-0.8/rust.json). **Alternatives** are passing solutions that differed from the reference. They are included in Passed.

| Model | Evidence / 160 | Intact / 240 | Passed / 39 | Alternatives |
| --- | ---: | ---: | ---: | ---: |
| 1.5B Base Q8 | 103 | 127 | 26 | 10 |
| 1.5B Q8 + LoRA | 117 | 182 | 26 | 7 |
| 1.5B Fused Q8 | 116 | 183 | 26 | 7 |
| 1.5B Base Q4 | 54 | 104 | 24 | 8 |
| 1.5B Q4 + LoRA | 111 | 165 | 23 | 5 |
| 1.5B Fused Q4 | 113 | 155 | 26 | 7 |
| 7B Base Q8 | 111 | 149 | 28 | 10 |
| 7B Q8 + LoRA | 129 | 220 | 30 | 6 |
| 7B Fused Q8 | 129 | 220 | 30 | 6 |
| 7B Base Q4 | 109 | 133 | 26 | 10 |
| 7B Q4 + LoRA | 127 | 206 | 31 | 7 |
| 7B Fused Q4 | 129 | 207 | 31 | 7 |

The fused 7B 4-bit model passed 31 tasks, including seven solutions an exact comparison would have missed. For example, the reference used `s.len()` for a string’s byte length. The suggestion `s.as_bytes().len()` passed the same checks.

<details markdown="1">
<summary>Rust-specific filtering compared with generic rules</summary>

We repeated the 39 tasks with the same prompts and generic rules. Gains and losses count tasks that changed verdict with Rust rules. These examples helped develop the rules. Passing the checks does not guarantee correct behavior on other inputs.

| Model | Generic passes | Rust passes | Gains | Losses |
| --- | ---: | ---: | ---: | ---: |
| 1.5B Base Q8 | 24 | 26 | 3 | 1 |
| 1.5B Q8 + LoRA | 26 | 26 | 0 | 0 |
| 1.5B Fused Q8 | 26 | 26 | 0 | 0 |
| 1.5B Base Q4 | 19 | 24 | 5 | 0 |
| 1.5B Q4 + LoRA | 23 | 23 | 0 | 0 |
| 1.5B Fused Q4 | 26 | 26 | 0 | 0 |
| 7B Base Q8 | 22 | 28 | 6 | 0 |
| 7B Q8 + LoRA | 29 | 30 | 1 | 0 |
| 7B Fused Q8 | 29 | 30 | 1 | 0 |
| 7B Base Q4 | 23 | 26 | 3 | 0 |
| 7B Q4 + LoRA | 30 | 31 | 1 | 0 |
| 7B Fused Q4 | 30 | 31 | 1 | 0 |

</details>

## Switching to Rust in VS Code

We switched between Go, Rust and Markdown nine times in each profile. All three models stayed loaded. The first Rust request includes model loading. Warm medians cover eight later Rust triggers or 24 triggers across all three languages.

| Profile | Server peak | First Rust request | Warm Rust median | Warm all languages |
| --- | ---: | ---: | ---: | ---: |
| All 1.5B Q8 | 6.07 GB | 0.95 s | 30.9 ms | 32.3 ms |
| Go 1.5B Q8, Rust and Markdown 7B Q4 | 11.50 GB | 1.13 s | 40.4 ms | 40.4 ms |
| All 7B Q8 | 25.52 GB | 1.45 s | 53.1 ms | 54.4 ms |

All 81 short requests used the expected model and token limit. We accepted and undid all 81 suggestions, 18 using Tab. All 27 repetitions of the Rust addition example inserted the expected operand. In each profile we also accepted a longer Rust suggestion in full and then just its first word. Typing cancelled nine requests before the first text arrived and nine during streaming. No stale text was inserted.

The longer example asked for an average that returned zero on empty input. All three Rust models divided the sum by the slice length without handling the empty slice. Accepting a suggestion confirms the editor interaction. Check edge cases before keeping the code.

## Test conditions

We used the responsive context preset, Qwen FIM, automatic multiline stopping, temperature zero and a 128-token limit. Each prompt ran once per configuration after warm-up, with caching and additional context off. Timing starts after prompt construction and ends when OpenInline decides what to offer. It excludes typing delay and drawing. The VS Code check uses short examples and times explicit requests from the editor.

The 720 development cases come from the Rust release comparison. Some repositories in the test set share owners with repositories used for training. They help compare model packaging and editor behavior. They cannot establish performance on unseen projects. Only the 39 synthetic tasks have executable checks.
