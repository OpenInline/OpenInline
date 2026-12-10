# Go completion checks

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

## Method

- The warm provider benchmark used 158 Go gaps from 34 repositories, a 128-token cap, temperature 0.1 and matched per-case seeds. A diagnostic command in a temporary copy called the provider and cleared state between independent cases. Timing includes context and transport, and excludes editor rendering. The different configurations ran sequentially. Small timing differences can reflect load.
- A match means the inserted file agrees with the reference after gofmt. The build subset includes packages that built offline and passed a negative control. Builds do not establish semantic correctness. The cross-file fixtures use 12 synthetic Go types in a sibling file never displayed in a pane. These are functional tests.
- Each rapid sequence issued four calls 80 ms apart, canceled earlier calls and scored the fourth. Reuse can return an answer without a new server request. A separate test canceled 18 requests at 35 ms. Late means the provider returned an item after cancellation.
- Additional checks removed eight lines apiece from copies of google/uuid v1.6.0, benbjohnson/clock v1.3.0 and cespare/xxhash/v2 v2.3.0. These modules were outside the 34-repository set. Here matches are exact text. This small set was reused while evaluating context choices.
- The local model harness, public source files and weights are outside this repository. On the development Mac, the experiment scripts are under `../theta-3b/night/localfim*`. The installed-package smoke test is independent of those files. Run `npm run test:editor` to check rendering, Tab, partial acceptance, undo, cancellation, context invalidation and exclusions with a mock server.

No result measures a developer's long-term suggestion acceptance rate.
