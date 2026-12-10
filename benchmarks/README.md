# Go completion benchmarks

The [benchmark runner](run.cjs) sends 12 short Go examples to a local server. It uses OpenInline's prompt builder, streaming client and stopping rules. It reads no project code or editor settings.

For TypeScript, Node.js, Python and Java, see the [additional completion samples](languages/README.md).

## Run the benchmark

Install Node.js 22 or 24 and Go with `gofmt` on your PATH. Start a [local server](../README.md#server-examples) that supports `GET /models` and `POST /completions`. Run the following from the repository root, substituting your API base, model ID and number of passes (1–100).

```sh
npm ci --ignore-scripts
npm run build
npm run --silent benchmark -- http://127.0.0.1:8080/v1 coder 3 > result.json
node -p 'require("./result.json").summary'
```

If the server requires a key, set `OPENINLINE_BENCH_KEY` in your environment. Check the model ID in the results before sharing them. For editor rendering and Tab acceptance, use the [editor tests](../CONTRIBUTING.md#editor-tests).

## Editor typing benchmark

Run `OPENINLINE_EDITOR_BENCH=1 npm run test:editor` from a POSIX shell to add a typing replay to the [packaged editor tests](../CONTRIBUTING.md#editor-tests). On PowerShell, set `$env:OPENINLINE_EDITOR_BENCH = "1"` before running `npm run test:editor`.

The replay opens a temporary Go file with 35,000 comment lines. A loopback fixture streams the rest of `value` after you type `v` and holds the stream open for 300 ms. The test types `a`, accepts the suggestion and checks the resulting code at four debounce settings and typing intervals. It reports request count, time from the second keystroke to the next provider offer (polled every 8 ms), and the interval between the first and last request. A single request has a zero interval. This interval does not measure time to visible text. Scheduler timing varies across editor versions and machines.

## Reading the results

The runner makes one unscored warm-up request, then repeats the examples in order. It uses Qwen markers, responsive context, 128 new tokens, temperature 0.1 and a 30-second timeout. It skips cross-file lookup and suggestion reuse. Server caching and sampling can affect repeat runs.

- `exact` counts insertions identical to the reference, including whitespace. `matches` compares the completed files after `gofmt`. `formatted` counts files that `gofmt` could parse. None of these measures whether the program behaves correctly.
- `first` measures time to the first nonempty text chunk. `ms` measures time to the end of the stream or a local stopping point. Both exclude editor scheduling, rendering and formatting.
- `p50` and `p95` use nearest-rank percentiles for successful requests. `over1500` counts requests beyond the default editor timeout. Check `errors` before comparing timings.

## Results

December 9, 2026 · M5 Ultra Mac Studio · 256 GB · One request at a time · No MTP head

Each row covers three passes over the same 12 examples. All 36 requests per configuration returned suggestions within 1500 ms. Click a configuration for individual samples.

| Server and checkpoint | Exact / 36 | After gofmt / 36 | First text p50 ms | Total p50 / p95 ms |
|---|---:|---:|---:|---:|
| [llama.cpp Q8_0](llama.json) | 36 | 36 | 7.6 | 19.9 / 27.7 |
| [Stock oMLX BF16](original.json) | 33 | 36 | 28.8 | 45.4 / 53.4 |
| [Stock oMLX public MLX Q4](omlx.json) | 3 | 6 | 18.9 | 85.0 / 163.1 |
| [Stock oMLX locally converted Q4](control.json) | 5 | 8 | 19.1 | 58.7 / 125.7 |
| [MLX-LM public MLX Q4](mlx-lm.json) | 3 | 6 | 27.6 | 72.3 / 612.0 |
| [Ollama Q8_0 import](ollama.json) | 0 | 0 | 8.4 | 123.9 / 238.3 |
| [Ollama Q8_0 plain template](ollama-raw.json) | 0 | 0 | 8.5 | 107.4 / 180.4 |

### Tested configurations

- **llama.cpp** build 12359 (`b1b770d90`) used [Qwen2.5-Coder 3B Q8_0](https://huggingface.co/ggml-org/Qwen2.5-Coder-3B-Q8_0-GGUF/tree/3b5e565e0306b2329d8a85ce2fc3767ffc694364), one slot and an 8192-token context. The GGUF SHA-256 was `a522a906e299ed34db738b9626b2cd0da9e446c14674468a22fc2eae3dbd344d`.
- **oMLX** 0.8.5 (`f7a8136`) used the [BF16 base](https://huggingface.co/Qwen/Qwen2.5-Coder-3B/tree/09d9bc5d376b0cfa0100a0694ea7de7232525803), a [public MLX 4-bit conversion](https://huggingface.co/mlx-community/Qwen2.5-Coder-3B-4bit/tree/529a507eac8bcf5117c34fd5a4e31922ccab9e47) and a local 4-bit conversion with group size 64. BF16 missed the same comparison expression on each pass before formatting. Both 4-bit builds often returned extra text.
- **MLX-LM** 0.32.3.dev8+g0d4d3d04f served the public MLX 4-bit model with `python -m mlx_lm.server --model /path/to/model --host 127.0.0.1 --port 18634`. The server accepted `default_model` even though it listed the model path.
- **Ollama** 0.40.18 used the llama.cpp GGUF. The first Modelfile contained `FROM /path/to/model.gguf`. The second used `FROM coder`, `TEMPLATE """{{ .Prompt }}"""` and `PARAMETER repeat_penalty 1` on separate lines. Both configurations often returned a whole function instead of the missing expression.

## Earlier context experiment

A separate [158-gap evaluation](go-results.json) compared context presets using a custom Qwen2.5-Coder 3B Go model and an experimental oMLX adapter with two-token prediction. It included context lookup and transport time. The public benchmark above uses different prompts, models and timing boundaries.

With responsive context, 112 of 158 completions matched after formatting, 61 of 69 packages built, and all 36 cross-file checks passed. Median latency was 140 ms and p95 was 262 ms. The original evaluation harness and model are outside this repository.
