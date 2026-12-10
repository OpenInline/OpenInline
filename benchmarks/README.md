# Reproduce a Go completion check

Use this small check to verify local server compatibility before benchmarking a real project. It runs through the compiled OpenInline prompt builder, streaming transport and Go stopping rules. It reads no editor settings or project code.

1. Install Node.js 22 or 24, npm and Go with `gofmt` on PATH. Run `npm ci --ignore-scripts` and `npm run build` from the repository root.
2. Start a loopback server with one base FIM model. Follow the [server examples](../README.md#server-examples). Check that `GET /v1/models` and `POST /v1/completions` are supported. Set `OPENINLINE_BENCH_KEY` in your shell only if required. Keep credentials out of logs and URLs.
3. Run the following command for llama.cpp, replacing the base and model with your own. The final argument is the number of passes (1–100). For oMLX with a model named original, use `http://127.0.0.1:8000/v1 original 3` instead.

```sh
npm run --silent benchmark -- http://127.0.0.1:8080/v1 coder 3 > result.json
node -p 'require("./result.json").summary'
```

4. Check `errors`, `offers`, `matches` and `exact` first. Inspect the separate warm-up result for loading delays. Repeat with no other active inference. Record versions, model revision, quantization, power state, parallelism, cache state and hardware. Review the output before sharing since it includes your model ID. A nonzero exit indicates setup or request failure. Quality is reported separately.
5. Test real rendering with the [optional live editor check](../CONTRIBUTING.md). No downloaded dataset or custom adapter is needed.

The [runner](run.cjs) sends one unscored warm-up and then the same 12 invented Go gaps in order each pass. It uses Qwen markers, responsive context, no cross-file lookups or extension reuse, 128 new tokens, temperature 0.1 and a 30-second measurement deadline. `over1500` counts requests beyond the extension's default 1500 ms limit. The warm-up may reuse a model already loaded. No seeds are forced. Server caching and sampling can change results.

Each sample stores milliseconds to first nonempty text and to stream completion or local stop. Times exclude formatting, network setup for model discovery, VS Code scheduling and rendering. Quantiles use nearest rank on successful responses. `formatted` counts syntactically formattable inserted files, `matches` compares them to the reference after gofmt, and `exact` compares the insertion byte for byte. None of these checks proves semantic correctness. The cases are repeated measurements of 12 short gaps, not 36 independent tasks.

## Standard server measurements

December 9, 2026 on a 256 GB M5 Ultra Mac Studio, one request at a time. Each row had 36 offers, no transport errors and no measured requests over 1500 ms. The linked JSON contains every sample. No MTP head was used.

| Server and checkpoint | Exact / 36 | After gofmt / 36 | First text p50 ms | Total p50 / p95 ms |
|---|---:|---:|---:|---:|
| [llama.cpp Q8_0](llama.json) | 36 | 36 | 7.6 | 19.9 / 27.7 |
| [Stock oMLX BF16](original.json) | 33 | 36 | 28.8 | 45.4 / 53.4 |
| [Stock oMLX public MLX Q4](omlx.json) | 3 | 6 | 18.9 | 85.0 / 163.1 |
| [Stock oMLX locally converted Q4](control.json) | 5 | 8 | 19.1 | 58.7 / 125.7 |
| [MLX-LM public MLX Q4](mlx-lm.json) | 3 | 6 | 27.6 | 72.3 / 612.0 |
| [Ollama Q8_0 import](ollama.json) | 0 | 0 | 8.4 | 123.9 / 238.3 |
| [Ollama Q8_0 plain template](ollama-raw.json) | 0 | 0 | 8.5 | 107.4 / 180.4 |

- llama.cpp build 12359 (`b1b770d90`) used [ggml-org Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF/tree/3b5e565e0306b2329d8a85ce2fc3767ffc694364), SHA-256 `a522a906e299ed34db738b9626b2cd0da9e446c14674468a22fc2eae3dbd344d`. One slot, 8192 context, alias `coder`.
- Stock oMLX 0.8.5 (`f7a8136`) used one concurrent request with the [original BF16 base](https://huggingface.co/Qwen/Qwen2.5-Coder-3B/tree/09d9bc5d376b0cfa0100a0694ea7de7232525803), [public MLX 4-bit](https://huggingface.co/mlx-community/Qwen2.5-Coder-3B-4bit/tree/529a507eac8bcf5117c34fd5a4e31922ccab9e47) and an untrained local 4-bit group-64 conversion of that BF16 base. The three BF16 exact misses were the same comparison expression on each pass. Both Q4 builds often generated extra text. These results are specific to the tested artifacts and short prompts.
- MLX-LM 0.32.3.dev8+g0d4d3d04f used `python -m mlx_lm.server --model /path/to/public-mlx-q4 --host 127.0.0.1 --port 18634` with the `default_model` alias. That alias worked even though discovery listed the local path instead.
- Ollama 0.40.18 used the same GGUF as llama.cpp. Import a Modelfile containing `FROM /path/to/model.gguf` via `ollama create coder -f Modelfile`. The second variant used `FROM coder`, `TEMPLATE """{{ .Prompt }}"""` and `PARAMETER repeat_penalty 1` on separate lines. The OpenAI completions route often returned a whole function. Neither configuration is recommended for this setup.

The two strongest configurations also passed a direct installed-extension test of a visible Go suggestion, Tab and Undo. Performance on larger gaps, other languages and slower hardware can differ considerably.

## Earlier experimental benchmark

December 9, 2026 · Mac Studio M5 Ultra · VS Code 1.148.0 · local oMLX 0.8.5 · Qwen2.5-Coder 3B Go blend Q8 · BF16 two-token MTP head

The [aggregate results](go-results.json) compare the experiments that selected the responsive preset. The extension does not require this model or MTP. Server cancellation results apply to the experimental streaming adapter.

| Configuration | Match / 158 | Build / 69 | Cross-file / 36 | Rapid match / 48 | Median / p95 ms |
|---|---:|---:|---:|---:|---:|
| Current file, 4096 / 1024 | 112 | 61 | 0 | 41 | 144 / 256 |
| Definitions, 4096 / 1024 | 112 | 61 | 36 | 41 | 145 / 264 |
| Definitions, 3072 / 1024 | 112 | 61 | 36 | 39 | 135 / 237 |
| Adaptive prefix | 112 | 61 | 36 | 41 | 141 / 263 |
| **Final adaptive build** | **112** | **61** | **36** | **40** | **139.95 / 261.81** |

The final build at `6d85fa9` met the original targets in this run. The two adaptive runs straddled 140 ms. Treat their median latency as approximately 140 ms. The final build passed 5/5 basic tests, matched 17/32 multiline cases and returned no late items on 102 pending cancellations. All 18 deliberate cancels stopped the corresponding server job.

All 48 fourth calls offered a suggestion. Of 192 rapid calls, 105 started a server request. Reuse made the fourth-call median 0.60 ms, with a 202 ms p95. All 24 one-character reuse probes returned the matching remainder. In the additional modules the final build matched 17/24 lines and compiled 20/24, with a 148 ms median. The balanced preset achieved 18 matches and 21 builds there, at 157 ms.

### Historical method

- The warm provider benchmark used 158 Go gaps from 34 repositories, a 128-token cap, temperature 0.1 and matched per-case seeds. A diagnostic command in a temporary copy called the provider and cleared state between independent cases. Timing includes context and transport, and excludes editor rendering. The different configurations ran sequentially. Small timing differences can reflect load.
- A match means the inserted file agrees with the reference after gofmt. The build subset includes packages that built offline and passed a negative control. Builds do not establish semantic correctness. The cross-file fixtures use 12 synthetic Go types in a sibling file never displayed in a pane. These are functional tests.
- Each rapid sequence issued four calls 80 ms apart, canceled earlier calls and scored the fourth. Reuse can return an answer without a new server request. A separate test canceled 18 requests at 35 ms. Late means the provider returned an item after cancellation.
- Additional checks removed eight lines apiece from copies of google/uuid v1.6.0, benbjohnson/clock v1.3.0 and cespare/xxhash/v2 v2.3.0. These modules were outside the 34-repository set. Here matches are exact text. This small set was reused while evaluating context choices.
- The local model harness, public source files and weights are outside this repository. On the development Mac, the experiment scripts are under `../theta-3b/night/localfim*`. The installed-package smoke test is independent of those files. Run `npm run test:editor` to check rendering, Tab, partial acceptance, undo, cancellation, context invalidation and exclusions with a mock server.

No result measures a developer's long-term suggestion acceptance rate.
