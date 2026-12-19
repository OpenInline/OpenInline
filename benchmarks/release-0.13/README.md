# OpenInline 0.13.0 Rust comparison

[Results and recommendations](https://docs.openinline.dev/performance/rust-fim/) · [Weights](weights.tsv) · [Aggregate scores](rust.json) · [Editor checks](editor.json)

We used [OpenInline 0.13.0](https://github.com/OpenInline/OpenInline/commit/e4f2d1032cb981400155c2d8cc4b44c1f62fa6da) and oMLX 0.8.5 on an M5 Ultra Mac Studio. The local VSIX build used the release tag. Rust FIM v0.1.0 is available in [1.5B](https://huggingface.co/collections/OpenInline/openinline-rust-fim-15b-6b25f35f80608db6596c56a9) and [7B](https://huggingface.co/collections/OpenInline/openinline-rust-fim-7b-6b25f360ebf8f90a44a40815).

## Repeat the comparison

1. For each size, use affine Q4 and Q8 MLX conversions of Qwen2.5-Coder Base with a group size of 64. Compare the unadapted model, the same weights with a separate Rust LoRA, and the standalone model with the tuning built in. Attach the adapter only to the unadapted model of the matching size. Check the SHA-256 hashes in [weights.tsv](weights.tsv).
2. Start a fresh loopback server for each configuration. Use one slot with prompt caching and burst decoding off. Send one short load request and two more warmups with an eight-token cap. Exclude those calls from the quality panels. Sample the server process’s physical footprint every 100 ms, including model load. Peak memory uses decimal GB and excludes VS Code.
3. Use the extension’s `windowFor`, `promptFor` and `generate` functions. Select the responsive preset, Qwen FIM, Rust rules, automatic multiline stopping, temperature zero, 128 tokens and a three-second timeout. Leave additional context, instructions, Economy Mode and completion reuse off. Run each gap once in the same order, serially. Check that the prompt hashes match across all configurations.
4. Time the call to `generate` until the extension returns its filtered insertion or declines to offer one. This includes loopback and streaming, with no editor delay, drawing or prompt construction. Report the median and nearest-rank P95, including empty decisions. First text uses only requests that returned nonempty streamed content. A match by a deadline must both pass the stated check and finish within the deadline.

## Quality panels

- **Natural** covers 240 original source gaps. An exact match preserves whitespace. A partial match is a shorter literal prefix with at least six characters after trimming. Count each result once. Gained and lost matches compare the same gap with the same-size, same-precision base.
- **Evidence** covers 160 gaps with an answer available before or after the cursor. **Missing** covers 80 related prompts without enough evidence. A visible offer on the latter counts as a guess, even if plausible. **Intact** covers 240 positions where no edit was requested. Success requires a clean empty decision. Errors never earn credit.
- These 720 development cases come from the model release comparison. They share source owners with training. The evidence prompts include related variants. This measures behavior in the extension and does not provide independent qualification. The aggregate files omit original code, prompts, answers and case identifiers.
- **Fixtures** covers the [39 checked-in Rust gaps](../preview-0.8/rust.json). Run the same prompts with generic rules as a separate control. These cases helped develop the extension’s Rust rules. Passing a few assertions does not prove a general solution.

## Check executable alternatives

Run `node benchmarks/preview-0.8/rust.cjs` for the trusted positive and negative controls. To collect new model text, follow the [live probe instructions](../preview-0.8/README.md#live-probes). Use the release’s generation path above for the final stop decision. The legacy probes collect raw chunks for inspection.

We reviewed distinct synthetic insertions before compiling them in their original fixtures. We checked syntax with Tree-sitter Rust, compiled for `wasm32-wasip1` using Rust 1.100.1 and ran the assertions with Wasmtime 51. Each instance had no mounted directories, 64 MiB of linear memory and 10 million units of fuel. Empty answers, syntax and compilation errors, traps and failed assertions counted as misses. Identical insertions in the same fixture shared a verdict. We verified the reference, valid alternative and wrong control for every case. Never run arbitrary generated code in the native fixture runner.

## Editor checks

Install the release build in a disposable VS Code profile. Connect to a separate oMLX instance with fused Go v0.3.0, Rust v0.1.0 and Markdown v0.2.0 models. Assign Rust and Markdown through language overrides. Use a short addition in each code file and a missing list item in Markdown. Cycle through those three files nine times per profile. The first cycle includes model loading. Each warm Rust median uses the next eight explicit triggers. The combined median uses all 24 warm triggers. Time from trigger to recorded offer, excluding file activation, acceptance and drawing. Test full and partial acceptance on a longer Rust example, then interrupt by typing before text and during streaming.

## Reading the aggregate files

- [Rust scores](rust.json) cover 12 configurations. `naturalExactByMs` counts exact matches by each deadline, cumulatively. Gains and losses compare each configuration with its matched base. `genericControl` reports the 39 generic-rule tasks, with gains and losses when switching to the Rust rules.
- [Timings](timings.tsv) cover the 9,108 main requests. First-text times exclude cases that ended before text arrived. The 468 generic controls and 72 short warmup calls ran separately.
- [Editor figures](editor.json) cover 105 interactions in VS Code 1.148.0. The short switching examples have much less context than the natural gaps.
- [Weight fingerprints](weights.tsv) list the local unadapted conversions and the model card revisions of the public Rust downloads. Each size uses the same separate adapter with its Q4 and Q8 bases.
