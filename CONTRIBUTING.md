# Contributing to OpenInline

## Build and test

Use Node.js 22 or 24, npm, Info-ZIP `unzip` and desktop VS Code 1.96 or later. Run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm run format:check
npm test
npm run package
npm run verify:package
node test/editor/run.cjs
```

`npm test` compiles TypeScript and runs the automated tests. Packaging creates `openinline.vsix`. Verification checks the archive contents, compiled modules, license, icon and preview flags. On Windows, use Git Bash with Info-ZIP for verification.

### Editor tests

The editor test installs the VSIX into a temporary profile and opens a sample Go workspace. Leave the window alone until it closes. A local test server supplies suggestions, so you can test typing, acceptance, cancellation and the dashboard without a model.

- Run `npm run test:editor` to rebuild and test in one step. For headless Linux, use `xvfb-run -a node test/editor/run.cjs` after packaging.
- Set `OPENINLINE_EDITING=1` when running `node test/editor/run.cjs` to exercise the [Go editing suite](benchmarks/editing/README.md) with controlled replies.
- For a separate typing replay in a POSIX shell, run `OPENINLINE_EDITOR_BENCH=1 node test/editor/run.cjs`. This replaces the guard picker scenario with four typing and debounce combinations.
- For nonstandard installations, set `CODE_BINARY` to the editor executable and `CODE_CLI` to its CLI. On Windows, set `CODE_BINARY` to the full path to `Code.exe`.
- To test the first suggestion with a live model, set `OPENINLINE_LIVE_PORT` and `OPENINLINE_LIVE_MODEL`. Use a warm server at `http://127.0.0.1:<port>/v1` without authentication. The test expects a space followed by `b` after `return a +`.
- For the optional billable OpenAI editor test, follow the [Responses pilot instructions](benchmarks/openai/README.md#packaged-vs-code-pilot).
- To refresh the screenshots, set `OPENINLINE_SCREENSHOT` and `OPENINLINE_DASHBOARD` to temporary PNG paths. Review the captures before copying them to `assets/`.

CI runs the Node tests and verifies the VSIX on every pull request and push to main. The README and changelog ship in the package.

CI skips opening VS Code when every change is a guide, a docs build file, a published benchmark report or a documentation check [recognized by the editor scope script](scripts/editor-scope.cjs). For example, updating `benchmarks/release-0.13/timings.tsv` with its guide skips the editor matrix. Adding a new fixture alongside it runs the full matrix.

Keep new report names explicit and [test both paths](test/editor-scope.test.cjs). Benchmark inputs, graders, runtime code, CI changes, tags and incomplete diffs still run the full editor matrix.

The driver allows two minutes for startup and keeps answering editor prompts for up to four minutes after the dashboard check. If a wait expires, the log identifies the expected marker and last scenario. Individual assertions and interaction timeouts still apply.

The **macOS editor** check prefers Apple silicon. Once the VSIX is ready, CI allows six minutes for a queued `macos-latest` runner. If it is still unassigned, Intel (`macos-26-intel`) takes over and tests the same VSIX. After Intel passes, the [cleanup workflow](.github/workflows/macos-retry.yml) retires any outstanding Apple silicon reservation. The PR shows a passing macOS check and an unused ARM test can show **Skipped**. A test failure on either architecture fails CI and blocks a release draft.

If the handoff stalls, the check reports the phase and last observed state. A missing job or VSIX does not qualify for an Intel fallback. Manually rerunning a failed macOS check uses Intel because GitHub reruns only the selected workflow. A new push or PR revision requests Apple silicon again.

See [Benchmarks](benchmarks/README.md) for server comparisons. For changes to the guides, follow the [documentation build and preview instructions](https://docs.openinline.dev/development/documentation/).

## Pull requests

Use public VS Code APIs and keep the extension free of runtime npm dependencies. Add regression tests for behavior changes. For changes to permissions, routing or file selection, test that unauthorized requests and excluded content stay blocked.

Run `npm run format` and the checks above. Update the README, setting descriptions and changelog as needed. Use synthetic examples and remove private code, paths and credentials from reports. Report [security issues](SECURITY.md) privately.

Check the CodeQL and dependency review results on your pull request. Dependency review fails if a change introduces a known vulnerability, including in development tools. Update or remove the affected dependency and rerun the tests.

Maintainers can use the [release checklist](RELEASING.md).
