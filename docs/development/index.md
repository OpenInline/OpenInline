# Extension architecture

OpenInline runs as a workspace extension in desktop VS Code. Its TypeScript modules compile to `out/`. The server is a separate process. No model weights or runtime npm dependencies ship with the extension.

## Follow one completion

<div class="request-flow" markdown>
<div markdown>

**VS Code**

Check the active editor, model, language and file permissions.

</div>
<div markdown>

**Reuse or generate**

Reuse eligible text. Otherwise, prepare the prompt and stream a fresh response.

</div>
<div markdown>

**Offer or discard**

Recheck the cursor and document. Return a valid suggestion only if the request is still current.

</div>
</div>

A cache hit needs no server request. A matching stream can continue in progress. [Guided requests](../configuration/guidance.md) and [one-time model comparisons](../configuration/models.md#compare-two-models) always skip reuse.

| Stage | Source in [src/](https://github.com/OpenInline/OpenInline/tree/main/src) | Responsibility |
| --- | --- | --- |
| Activate | `extension.ts`, `runtime.ts`, `power.ts` | Register providers and event handlers. Manage the status bar, power checks and warm-up. |
| Configure | `settings.ts`, `commands.ts`, `quickSettings.ts`, `guidedSetup.ts`, `setupOptions.ts`, `notifications.ts`, `discovery.ts`, `diagnostics.ts` | Validate machine settings, handle commands and discard model lists when the endpoint or credentials change. |
| Check eligibility | `provider.ts`, `languages.ts`, `scope.ts`, `document.ts`, `context.ts` | Check file type, workspace boundaries, exclusions and size. Read the text near the cursor. |
| Customize one request | `instructions.ts`, `project.ts`, `guidance.ts`, `modelCommands.ts` | Bind an instruction or alternate model to one editor position. Only the instruction command reads project guidance. Both skip reuse. |
| Plan the request | `request.ts`, `session.ts` | Resolve the language's model and generation settings. Check for a matching stream or a recent suggestion, including optional [editor revisits](../performance/measure.md#context-and-reuse). |
| Build a prompt | `fim.ts`, `infill.ts`, `context.ts`, `goContext.ts`, `languageContext.ts` | Trim the context window, look up optional declarations and build the FIM or Responses prompt. |
| Generate | `transport.ts`, `generation.ts` | Validate the destination, send the request with its endpoint key, parse responses and enforce timeouts. |
| Process text | `completion.ts`, `fim.ts`, `java.ts`, `javascript.ts`, `markdown.ts`, `python.ts`, `rust.ts` | Apply language rules as the response streams in. Check Java repetitions and cutoffs once the insertion is final. |
| Offer text | `adjacent.ts`, `syntax.ts`, `provider.ts` | Suppress copies of adjacent text, preserve closing delimiters and offer the insertion if the cursor and document still match. |
| Observe | `details.ts`, `activity.ts`, `metrics.ts`, `pricing.ts`, `dashboard.ts` | Explain the latest attempt. With metrics enabled, track [recent activity](../performance/measure.md#recent-activity), counts, timings and estimated cost from token receipts. |

The provider checks document versions and cancellation before returning a result. With reuse enabled, a cancelled stream can stay available for 12 ms before the first visible text or 80 ms afterward. The optional `streamHandoff` setting lets the next automatic request wait up to 8 ms within that first window. The editor and Responses benchmarks use the same stream processor for cursor markers, output limits and stopping decisions.

Additional language lookups use the VS Code type definition and definition commands for the receiver or call. The extension selects matching members and relevant imports within the byte budget and skips the visible-editor fallback. Go definition lookup and the visible-editor fallback share source reads within a single request. When both find the same declaration line, they also share its extracted snippet. A later request can reuse a definition location, but it checks permissions again and reads the current document. The lookup budget includes the visible-editor scan. A synchronous VS Code read can finish after the deadline, in which case OpenInline discards the late result. See [Privacy](../PRIVACY.md) for lifetimes and content boundaries.

## Develop in VS Code

1. Follow the [build and test checklist](../CONTRIBUTING.md#build-and-test) from a clean checkout. Python is only needed for the separate documentation workflow.
2. Run `npm run build` after TypeScript edits. From the repository root in a POSIX shell, open a separate Extension Development Host with `code --extensionDevelopmentPath="$PWD"`. Open a trusted sample folder there.
3. Exercise the changed command or suggestion with synthetic code. Reload the development window after rebuilding. Use **Developer: Show Running Extensions** to check activation.
4. Add focused tests in [test/](https://github.com/OpenInline/OpenInline/tree/main/test). Use the packaged editor test for cancellation, acceptance and dashboard behavior. Its default server is a local fixture.

Review the [contribution process](../CONTRIBUTING.md#pull-requests) before opening a pull request. Keep documentation builds separate using the [site guide](documentation.md).
