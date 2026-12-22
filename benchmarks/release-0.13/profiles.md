# Switching LoRA profiles in oMLX 0.8.8

[Setup guide](https://docs.openinline.dev/providers/omlx/#language-profiles) · [Performance overview](https://docs.openinline.dev/performance/#profile-switching)

OpenInline 0.13.0 switched between five language adapters and the unadapted base on one [oMLX 0.8.8](https://github.com/jundot/omlx/releases/tag/v0.8.8) engine. Across 900 comparisons, the extension returned the same insertion or silence as separate copies of the base running those adapters statically. The fused checkpoints gave different results on 50 of those comparisons.

## Measured configurations

We tested on an M5 Ultra Mac Studio with 256 GB of memory and macOS 27.2.1. The signed macOS 26–27 application used MLX 0.32.5. We used the [published OpenInline VSIX](https://github.com/OpenInline/OpenInline/releases/tag/v0.13.0) for the extension code and editor checks.

For each row we started a fresh server with one of three configurations. **Profiles** loaded the base once and exposed five adapter profiles. **Static** loaded six copies of the same base, five with an adapter and one without. **Fused** loaded five standalone fine-tunes plus the same unadapted base. All six routes stayed available throughout each run.

| Base | Configuration | Peak GiB | First six, s | Warm median, ms | Warm P95, ms | Exact / 225 | Offers / 225 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.5B Q4 | Profiles | 1.71 | 0.96 | 31.5 | 70.5 | 126 | 215 |
| 1.5B Q4 | Static | 6.56 | 4.23 | 33.3 | 74.2 | 126 | 215 |
| 1.5B Q4 | Fused | 6.49 | 4.80 | 22.6 | 48.8 | 134 | 218 |
| 1.5B Q8 | Profiles | 2.43 | 1.54 | 32.4 | 78.7 | 134 | 219 |
| 1.5B Q8 | Static | 10.83 | 4.31 | 31.8 | 77.7 | 134 | 219 |
| 1.5B Q8 | Fused | 10.83 | 5.18 | 25.4 | 63.9 | 135 | 219 |
| 7B Q4 | Profiles | 5.21 | 1.28 | 45.8 | 117.6 | 150 | 218 |
| 7B Q4 | Static | 26.01 | 5.97 | 48.8 | 118.9 | 150 | 218 |
| 7B Q4 | Fused | 25.71 | 6.70 | 40.6 | 98.5 | 149 | 219 |
| 7B Q8 | Profiles | 8.75 | 1.64 | 62.3 | 180.0 | 147 | 218 |
| 7B Q8 | Static | 47.24 | 8.01 | 64.6 | 180.3 | 147 | 218 |
| 7B Q8 | Fused | 46.96 | 8.53 | 56.8 | 149.0 | 148 | 220 |

Peak is the server process’s physical footprint sampled every 50 ms, including loading. First six sums the initial request to each route, including lazy loading. We did not flush the operating system’s file cache. Warm times cover the extension’s generation call over loopback through its final filtered decision, including silence. The editor’s debounce, display and acceptance are outside this interval.

## Repeating the comparison

Use unadapted MLX Community Qwen2.5-Coder Base. The tested revisions were [1.5B Q4](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-4bit/tree/a18a8bf7bf0563001cb807abff12a98d4a1ae43c), [1.5B Q8](https://huggingface.co/mlx-community/Qwen2.5-Coder-1.5B-8bit/tree/3f5e9928d58e9fc4071265862aa220cfd4258ab8), [7B Q4](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-4bit/tree/cab20e400ce53ba487d9403ad7fddc3db793277b) and [7B Q8](https://huggingface.co/mlx-community/Qwen2.5-Coder-7B-8bit/tree/e7a14c151ced7fe168489d7eaf6c6525c9181c12).

Match the size and release of each [OpenInline](https://huggingface.co/OpenInline) LoRA and fused model. Go used v0.4.0 for 1.5B and v0.3.0 for 7B. Java and Markdown used v0.2.0. Rust and TypeScript used v0.1.0. Python used the unmodified base in every configuration.

1. Use the responsive preset, Qwen FIM, automatic multiline handling, temperature zero, 24 Markdown tokens and 128 code tokens. Turn off server prompt caching and burst decoding. Allow four request slots and send one request at a time.
2. Warm up each route with its first example. Then interleave the files below in order, one example per language per round, skipping exhausted sets. Run each example once per configuration. Use the same prompts in each configuration. Pass `bench.go`, `guide.md`, `Demo.java`, `lib.rs`, `math.ts` and `demo.py` respectively to `promptFor`.
3. Compare the output of `generate` with the literal reference and with the other two configurations. Include empty offers in the denominator. There were no request errors.

| Language | Cases | Source |
| --- | ---: | --- |
| Go | 12 | [Original examples](../run.cjs) |
| Markdown | 72 | [Markdown fixtures](../markdown/cases.json) |
| Java | 37 | [Language fixtures](../languages/cases.cjs) |
| Rust | 39 | [Rust fixtures](../preview-0.8/rust.json) |
| TypeScript | 32 | [Language fixtures](../languages/cases.cjs) |
| Python | 33 | [Language fixtures](../languages/cases.cjs) |

These are short development examples. Exact matches can miss equivalent code or wording. Use these results to compare the costs of switching and packaging. For coding and writing quality, see the [language benchmarks](https://docs.openinline.dev/performance/). Other workloads can change the ranking. A single fused model needs far less memory than the six-model setup.

## VS Code and isolation checks

We installed the VSIX in fresh VS Code 1.148.0 profiles and tested each of the four public bases with Balanced burst decoding and prompt caching enabled. Two passes per configuration covered Go, Markdown, Java, Rust, TypeScript, Python and TSX. We checked the outgoing model ID, waited for visible ghost text and pressed Tab. All 56 insertions were accepted on the intended route. Eight more requests cancelled when typing or switching files, without stale insertions.

A separate Q8 routing check used the original locally converted bases to compare against earlier runs. All 288 warm responses and 48 concurrent responses matched independent static controls. For the same long prompt, every first visit to a different route reused zero tokens. Revisiting that route restored 1,024 tokens, including after restarting the server. A missing adapter returned HTTP 409 while the base and a working profile remained available.

A live prefix check changed a hyphen to an underscore on one retry out of 12. This also happened in two separate runs with only the static TypeScript adapter. Switching profiles was unnecessary to reproduce it. Deterministic sampling alone does not guarantee identical results across different batch conditions.
