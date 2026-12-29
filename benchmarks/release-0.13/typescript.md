# TypeScript and TSX comparison

[Performance guide](https://docs.openinline.dev/performance/typescript-fim/) · [Aggregate results](typescript.json)

## Setup

We used the [OpenInline 0.13.0 VSIX](https://github.com/OpenInline/OpenInline/releases/tag/v0.13.0) on an M5 Ultra Mac Studio with 256 GB of unified memory. The benchmark calls the packaged extension’s context window, Qwen prompt and streaming generation functions. The timer starts after prompt construction and ends when the extension returns its insertion or declines to offer one. It includes local transport and filtering. Typing delay and VS Code rendering are outside the measurement.

We compared 1.5B and 7B Qwen2.5-Coder Base at four and eight bits. For each size and precision, we tested the unadapted weights, those same weights with the TypeScript FIM v0.1.0 adapter and the standalone fine-tune. All use MLX affine quantization with a group size of 64. The standalone model includes the tuning before quantization.

Each configuration ran in an isolated oMLX 0.8.5 process with one request slot, caching and burst decoding off, and three short warmups. We used the responsive preset, automatic multiline handling, temperature zero, a 128-token limit and a three-second timeout. We checked the prompt hashes against the original TypeScript FIM qualification cases and sampled the server process’s physical footprint every 100 ms, including loading. Peak memory is in decimal GB and excludes VS Code.

## What each comparison measures

Each configuration received the same 876 prompts in the same order. We reused a subset of the TypeScript FIM v0.1.0 qualification cases, so these results overlap with the earlier evaluation.

- **Original edits** cover all 512 source gaps, including 128 TSX gaps. Count a match only if the filtered insertion restores the original text exactly. A deadline credits a match when its final decision arrives by that time. All 512 decisions contribute to the median and nearest-rank 95th percentile.
- **Functions** cover 160 exercises across 20 task families, including 40 TSX exercises. All reference solutions passed the checks and all negative controls failed. Equivalent implementations count when they pass the original TypeScript compiler and runtime assertions. Only developer-written exercises run in the test harness.
- **Intact code** covers 96 cases ending in a return or throw. Success means leaving the existing code alone. This is a narrow stopping check.
- **Context** covers one group from each of 18 task families, selected by the lowest SHA-256 of the group ID before generation. Each group has two versions with evidence before the cursor, two with evidence after it and two with the required fact missing. Count exact insertions on the 72 answerable prompts and silence on the 36 ambiguous ones. Errors and empty completions at the length limit receive no credit.

The 12 configurations completed 10,512 measured requests with no request errors. The 36 warmups do not contribute to the scores. In the aggregate file, `gained` and `lost` compare exact matches with the base at the same precision. A matched prefix is a shorter insertion of at least six characters after trimming that starts the reference answer. Repetition counts are heuristic flags.

One pass per configuration measures this workload on this machine. Small count differences may change on other examples. The public results contain aggregates only. The [profile switching comparison](profiles.md) uses oMLX 0.8.8 and a separate set of short prompts.
