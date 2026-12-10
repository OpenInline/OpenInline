# Extension architecture

OpenInline runs as a workspace extension in desktop VS Code. Its TypeScript modules compile to `out/`. The server is a separate process. No model weights or runtime npm dependencies ship with the extension.

## Follow one completion

| Stage | Source in [src/](https://github.com/nick-rose-gh/OpenInline/tree/main/src) | Responsibility |
| --- | --- | --- |
| Activate | `extension.ts`, `runtime.ts`, `settings.ts`, `power.ts` | Register providers and commands, read machine settings, manage the status bar, power checks and warm-up |
| Check eligibility | `languages.ts`, `scope.ts`, `context.ts` | Match language and file, enforce workspace boundaries, size limits and exclusions |
| Check for reuse | `session.ts` | Compare the document scope and both sides of the cursor with the current job. Cancel stale work or reuse a matching result. |
| Build a prompt | `fim.ts`, `context.ts` | Window the text, optionally look up Go declarations and apply the selected template |
| Generate | `transport.ts`, `generation.ts` | Validate the destination, send the request with its endpoint key, parse responses and enforce timeouts |
| Offer text | `completion.ts`, `fim.ts`, `extension.ts` | Apply language rules, guard against repeated suffixes and return a current, nonempty inline item |
| Observe | `metrics.ts` | Track optional in-memory counts and rolling timings |

The provider checks document versions and cancellation before returning a result. A cancelled caller can release a stream briefly for a matching successor. Definition caching stores locations and checks permissions again when reading code. See [Privacy](../PRIVACY.md) for lifetimes and content boundaries.

## Develop in VS Code

1. Follow the [build and test checklist](../CONTRIBUTING.md#build-and-test) from a clean checkout. Python is only needed for the separate documentation workflow.
2. Run `npm run build` after TypeScript edits. From the repository root in a POSIX shell, open a separate Extension Development Host with `code --extensionDevelopmentPath="$PWD"`. Open a trusted sample folder there.
3. Exercise the changed command or suggestion with synthetic code. Reload the development window after rebuilding. Use **Developer: Show Running Extensions** to check activation.
4. Add focused tests in [test/](https://github.com/nick-rose-gh/OpenInline/tree/main/test). Use the packaged editor test for cancellation, acceptance and dashboard behavior. Its default server is a local fixture.

Review the [contribution process](../CONTRIBUTING.md#pull-requests) before opening a pull request. Keep documentation builds separate using the [site guide](documentation.md).
