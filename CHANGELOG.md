# Changelog

## 0.1.1 (preview)

- Keep existing closing delimiters and stop at the end of a Go function even when a server sends several lines together. Handle Windows line endings consistently.
- Cancel stale generation when the cursor moves. Reuse matching suggestions without waiting through the typing delay. Skip document preparation for superseded requests when no suggestion is available.
- Reuse Go definition locations while typing a member name. Fall back to visible declarations and retry stalled language providers.
- See first-text latency, reuse, cancellation, lookup timeouts and stopping reasons in the optional performance dashboard.
- Add Marketplace installation instructions, light and dark banners, and [Go benchmarks](benchmarks/README.md) comparing BF16, Q8 and Q4.

## 0.1.0 (preview)

First preview of OpenInline for Go in VS Code.

- Get inline suggestions from a local FIM server, automatically or on demand.
- Optionally enable TypeScript, JavaScript, Python and Java, or add other languages with generic rules.
- Include related Go definitions and exclude files by glob.
- Adjust context size, generation limits and timing for your hardware.
- Track latency, reuse and acceptance in an optional session dashboard.
