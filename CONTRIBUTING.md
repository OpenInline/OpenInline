# Contributing to OpenInline

Keep suggestions fast, cancellable and local by default. Use the public VS Code API and keep runtime npm dependencies at zero. Server-specific acceleration stays outside this extension.

## Development

Use Node.js 22 or 24, npm, Git, Info-ZIP unzip and desktop VS Code 1.96 or later. Run from the repository root.

```sh
npm ci --ignore-scripts
npm run format:check
npm test
npm run package
npm run verify:package
npm run test:editor
```

`npm run build` compiles TypeScript into `out/`. `npm run format` applies Prettier. The package command creates a preview `openinline.vsix`. Verification compares compiled modules, the icon, manifest flags, license and packaged paths. Use Git Bash with Info-ZIP or WSL for archive verification on Windows.

The editor test installs the VSIX into disposable directories and opens a synthetic Go workspace with a loopback fixture, in-memory secrets and no other inline extensions. It uses a private Chromium pipe for that child process. It checks visible ghost text, Tab, undo, partial acceptance, cancellation, definitions, exclusions, manual mode, sampling, custom markers, warm-up, debounce, timeouts, status, recovery and dashboard reset. Do not interact with the test window. Set `CODE_BINARY` to the VS Code executable and `CODE_CLI` to its CLI if needed. On Windows use the full path to Code.exe. Linux without a desktop can use `xvfb-run -a node test/editor/run.cjs` after packaging.

For optional real-model validation, set `OPENINLINE_LIVE_PORT` and `OPENINLINE_LIVE_MODEL` before running the editor test. The first suggestion comes directly from that local server at `127.0.0.1` under `/v1`. The fixture expects exactly a space followed by `b`. Use a warm, keyless test instance. All subsequent checks use the fixture. See [benchmark instructions](benchmarks/README.md) for throughput and quality comparisons.

To refresh documentation images, set `OPENINLINE_SCREENSHOT` and `OPENINLINE_DASHBOARD` to temporary PNG paths for the editor test. Inspect both captures before copying into `assets/`. Only the fixture workspace should be visible.

## Changes and releases

- Add regression tests with synthetic data. Run all checks above and describe any missing platform coverage. Update README, manifest descriptions and changelog together.
- Keep pull requests focused. Never submit model weights, personal paths, private code, request logs, tokens or screenshots containing real projects. Follow [SECURITY.md](SECURITY.md) for vulnerabilities.
- CI builds a single preview VSIX on Linux, verifies its contents, and passes that artifact to Linux minimum/current, Windows and macOS editor jobs. A release tag matching the manifest version runs the same checks and attaches the exact tested VSIX and SHA-256 to a draft GitHub prerelease. See [release checklist](RELEASING.md).
