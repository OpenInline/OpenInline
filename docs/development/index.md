# Extension architecture

OpenInline runs as a workspace extension in desktop VS Code. Its TypeScript modules compile to `out/`. The server is a separate process. No model weights or runtime npm dependencies ship with the extension.

## Follow one completion

| Stage | Source in [src/](https://github.com/nick-rose-gh/OpenInline/tree/main/src) | Responsibility |
| --- | --- | --- |
| Activate | `extension.ts`, `runtime.ts`, `settings.ts`, `quickSettings.ts`, `power.ts` | Register providers and commands, read machine settings, manage the status bar, power checks and warm-up |
| Check eligibility | `languages.ts`, `scope.ts`, `document.ts`, `context.ts` | Check file type, workspace boundaries, exclusions and size. Read the text near the cursor. |
| Guide one request | `instructions.ts`, `project.ts`, `guidance.ts` | For explicit guided requests, validate optional workspace guidance and bind the instruction to one editor position. Skip suggestion reuse. |
| Check for reuse | `session.ts` | Cancel stale requests. Look for a matching stream or a recent suggestion in the active editor. |
| Build a prompt | `fim.ts`, `infill.ts`, `context.ts` | Trim the context window, look up optional Go declarations and build the FIM or Responses prompt |
| Generate | `transport.ts`, `generation.ts` | Validate the destination, send the request with its endpoint key, parse responses and enforce timeouts |
| Offer text | `completion.ts`, `fim.ts`, `markdown.ts`, `extension.ts` | Apply language rules, guard against repeated suffixes and return a current, nonempty inline item |
| Observe | `metrics.ts`, `pricing.ts` | Track session counts, rolling timings and estimated cost from token receipts when metrics are enabled |

The provider checks document versions and cancellation before returning a result. After cancellation, OpenInline waits up to 80 ms for a matching request to take over the stream when reuse is enabled. Definition caching stores locations and checks permissions again when reading code. See [Privacy](../PRIVACY.md) for lifetimes and content boundaries.

## Develop in VS Code

1. Follow the [build and test checklist](../CONTRIBUTING.md#build-and-test) from a clean checkout. Python is only needed for the separate documentation workflow.
2. Run `npm run build` after TypeScript edits. From the repository root in a POSIX shell, open a separate Extension Development Host with `code --extensionDevelopmentPath="$PWD"`. Open a trusted sample folder there.
3. Exercise the changed command or suggestion with synthetic code. Reload the development window after rebuilding. Use **Developer: Show Running Extensions** to check activation.
4. Add focused tests in [test/](https://github.com/nick-rose-gh/OpenInline/tree/main/test). Use the packaged editor test for cancellation, acceptance and dashboard behavior. Its default server is a local fixture.

Review the [contribution process](../CONTRIBUTING.md#pull-requests) before opening a pull request. Keep documentation builds separate using the [site guide](documentation.md).
