import * as vs from "vscode";
import { basename } from "node:path";
import { ContextIndex, excluded } from "./context";
import { languageIds, rulesFor } from "./languages";
import { runRequest } from "./generation";
import { firstGoGuard, promptFor, windowFor } from "./fim";
import { infillPrompt } from "./infill";
import { diagnosticReport } from "./diagnostics";
import { DocumentReader } from "./document";
import { permitted } from "./scope";
import { Session, type Reuse } from "./session";
import { modelFor, registerCommands, secretName } from "./settings";
import { failureStatus } from "./transport";
import { Runtime } from "./runtime";
import { setTimeout as sleep } from "node:timers/promises";
import { Instructions } from "./instructions";
import { guidedInput } from "./guidance";

class Provider implements vs.InlineCompletionItemProvider {
  readonly instructions = new Instructions();
  private reader = new DocumentReader();
  private session = new Session();
  private index = new ContextIndex();
  private revision = 0;
  readonly runtime: Runtime;
  private credential?: Thenable<string | undefined>;
  private activeUri?: string;
  private cursor?: { version: number; pos: vs.Position };
  private guardChoices?: vs.InlineCompletionItem[];

  cancelPending() {
    this.guardChoices = undefined;
    this.instructions.cancel();
  }

  moved(editor: vs.TextEditor) {
    this.instructions.moved(editor);
    // Moving within the same version cannot be a typed-through edit. Some
    // editor versions leave the old provider token live until the next request.
    if (
      editor === vs.window.activeTextEditor &&
      this.cursor?.version === editor.document.version &&
      this.activeUri === editor.document.uri.toString() &&
      !editor.selection.active.isEqual(this.cursor.pos)
    ) {
      this.revision++;
      this.session.move();
      this.guardChoices = undefined;
      this.cursor = undefined;
    }
  }
  constructor(private readonly secrets: vs.SecretStorage) {
    this.runtime = new Runtime(secrets, () => {
      this.credential = undefined;
      this.invalidate();
    });
  }
  private apiKey(base: string) {
    if (!this.credential) {
      const pending = this.secrets.get(secretName(base));
      this.credential = pending;
      pending.then(undefined, () => {
        if (this.credential === pending) this.credential = undefined;
      });
    }
    return this.credential;
  }

  accepted(length: number) {
    if (this.runtime.config?.metrics && Number.isSafeInteger(length) && length > 0) {
      this.runtime.stats.accepted++;
      this.runtime.stats.acceptedChars += length;
    }
  }

  invalidate(doc?: vs.TextDocument, changes?: readonly vs.TextDocumentContentChangeEvent[]) {
    this.cancelPending();
    if (doc && changes) this.reader.changed(doc, changes);
    else this.reader.reset();
    if (doc && changes && doc.uri.toString() === this.activeUri) this.index.changed(doc, changes);
    else this.index.clear();
    // Active edits may type through a suggestion. Off-window edits change its scope.
    if (doc && doc.uri.toString() === this.activeUri) return;
    this.revision++;
    this.session.clear();
  }

  // A sibling save can invalidate Go context without changing the editor,
  // cursor or instruction being entered. Rebuild context on the next request.
  definitionsChanged() {
    if (
      !this.runtime.config?.definitions ||
      vs.window.activeTextEditor?.document.languageId !== "go"
    )
      return;
    this.index.clear();
    this.guardChoices = undefined;
    this.revision++;
    this.session.clear();
  }

  async provideInlineCompletionItems(
    doc: vs.TextDocument,
    pos: vs.Position,
    context: vs.InlineCompletionContext,
    token: vs.CancellationToken,
  ) {
    const cfg = this.runtime.config;
    const manual = context.triggerKind === vs.InlineCompletionTriggerKind.Invoke;
    if (!cfg?.enabled || this.runtime.paused || (!manual && !cfg.autoTrigger)) return [];
    const editor = vs.window.activeTextEditor;
    if (
      token.isCancellationRequested ||
      editor?.document !== doc ||
      !editor.selection.active.isEqual(pos)
    )
      return [];
    const guidance = manual ? this.instructions.take(doc, pos, cfg) : undefined;
    const rules = rulesFor(doc.languageId, cfg);
    const model = modelFor(cfg, rules);
    if (!rules || !model) return [];
    // VS Code explicitly re-requests the alternatives when cycling an automatic
    // offer. Keep that one list independent of the model response cache.
    const choices =
      manual &&
      !guidance &&
      !context.selectedCompletionInfo &&
      this.activeUri === doc.uri.toString() &&
      this.cursor?.version === doc.version &&
      this.cursor.pos.isEqual(pos)
        ? this.guardChoices
        : undefined;
    this.guardChoices = undefined;
    const started = performance.now();
    const revision = ++this.revision;
    const version = doc.version;
    const folder = vs.workspace.getWorkspaceFolder(doc.uri);
    const current = () =>
      !token.isCancellationRequested &&
      revision === this.revision &&
      doc.version === version &&
      !doc.isClosed &&
      vs.window.activeTextEditor?.document === doc &&
      vs.window.activeTextEditor.selection.active.isEqual(pos);
    if (!vs.workspace.isTrusted || !folder || doc.uri.scheme !== "file" || !current()) return [];
    const cancel = new AbortController();
    const listener = token.onCancellationRequested(() => cancel.abort());
    let end: ReturnType<Runtime["start"]> | undefined;
    const stats = cfg.metrics ? this.runtime.stats : undefined;
    let eligible = false;
    const debounce = async (ms: number) => {
      try {
        await sleep(ms, undefined, { signal: cancel.signal });
      } catch (error) {
        if (stats && cancel.signal.aborted) stats.debounced++;
        throw error;
      }
    };
    try {
      const delay = manual ? 0 : cfg.debounceMs;
      const mayReuse = !guidance && cfg.completionCache && this.session.available;
      if (delay && !mayReuse) await debounce(delay);
      if (!current()) return [];
      const selected = context.selectedCompletionInfo;
      if (selected && (!selected.range.isSingleLine || !selected.range.contains(pos))) return [];
      const range = selected?.range ?? new vs.Range(pos, pos);
      if (excluded(doc, folder, cfg.exclude)) return [];
      // A matching job can skip the delay, but never skip authorization.
      if (
        !mayReuse &&
        (!(await permitted(folder.uri.fsPath, doc.uri.fsPath, doc.languageId)) || !current())
      )
        return [];
      const view = this.reader.read(doc, range, cfg.prefixCharacters, cfg.suffixCharacters);
      if (!view) return [];
      const { cursor: offset, right } = view;
      const left = view.left + (selected?.text ?? "");
      const uri = doc.uri.toString();
      const scope = JSON.stringify([
        folder.uri.toString(),
        uri,
        doc.languageId,
        cfg,
        selected?.text,
        view.whole && !selected ? null : view.generation,
        view.start,
      ]);
      const snapshot = {
        scope,
        left,
        right,
        historyVersion: selected ? undefined : view.whole ? 0 : version,
      };
      if (mayReuse) {
        if (!this.session.matches(snapshot)) {
          this.session.move();
          if (delay) await debounce(delay);
        }
        if (
          !current() ||
          !(await permitted(folder.uri.fsPath, doc.uri.fsPath, doc.languageId)) ||
          !current()
        )
          return [];
      }
      if (choices) return choices;
      this.activeUri = uri;
      this.cursor = { version, pos };
      eligible = true;
      if (stats) stats.calls++;
      end = this.runtime.start(model);
      let reuse: Reuse | undefined;
      const suggestion = await this.session.suggest(
        snapshot,
        cancel.signal,
        async (signal, progress) => {
          const start = performance.now();
          // A very long identifier may hide an operator before the read
          // window. Only responsive sizing needs to inspect the rest of that line.
          const currentLine =
            cfg.context === "responsive" &&
            !cfg.prefixCharacters &&
            range.start.character > view.left.length
              ? doc.lineAt(range.start.line).text.slice(0, range.start.character) +
                (selected?.text ?? "")
              : undefined;
          const gap = windowFor(
            { left, right },
            cfg.context,
            cfg.prefixCharacters,
            cfg.suffixCharacters,
            currentLine,
          );
          const [snippets, key] = await Promise.all([
            rules === "go" &&
            cfg.definitions &&
            !selected &&
            (cfg.apiMode === "responses" ||
              cfg.template !== "custom" ||
              cfg.customTemplate.includes("{{context}}"))
              ? this.index.gather(doc, folder, gap.left, offset, cfg.exclude, cfg.lookupMs, stats)
              : [],
            this.apiKey(cfg.base),
          ]);
          signal.throwIfAborted();
          const input =
            guidance && (rules === "go" || rules === "markdown")
              ? guidedInput(
                  gap,
                  snippets,
                  rules,
                  guidance,
                  cfg.apiMode === "responses" ? "responses" : cfg.template,
                )
              : { gap, snippets };
          const prompt =
            cfg.apiMode === "responses"
              ? infillPrompt(doc.languageId, input.gap, input.snippets)
              : promptFor(
                  input.gap,
                  cfg.template,
                  input.snippets,
                  basename(doc.fileName),
                  cfg.customTemplate,
                );
          const ready = performance.now();
          if (stats) {
            if (snippets.length) stats.withDefinitions++;
            stats.contextMs += ready - start;
            stats.bytes += Buffer.byteLength(
              typeof prompt === "string" ? prompt : prompt.input + prompt.instructions,
            );
          }
          return runRequest(
            { base: cfg.base, key, allowRemote: cfg.allowRemote },
            rules === "markdown" ? { ...cfg, model, maxTokens: cfg.markdownMaxTokens } : cfg,
            prompt,
            signal,
            gap,
            rules,
            progress,
            stats,
          );
        },
        (kind) => {
          reuse = kind;
          if (stats) stats[kind]++;
        },
        !guidance && cfg.completionCache,
      );
      if (!current()) return [];
      end(reuse === "cache" ? undefined : true);
      end = undefined;
      if (!suggestion.trim()) return [];
      if (stats) stats.offer(performance.now() - started, reuse, suggestion.length);
      const guard =
        rules === "go" && !selected ? firstGoGuard({ left, right }, suggestion) : undefined;
      const items = (guard ? [suggestion, guard] : [suggestion]).map((text) => {
        const item = new vs.InlineCompletionItem((selected?.text ?? "") + text, range);
        if (stats) {
          item.command = {
            command: "openInline.recordAcceptance",
            title: "Count accepted completion",
            arguments: [text.length],
          };
        }
        return item;
      });
      if (guard && !manual) this.guardChoices = items;
      return items;
    } catch (error) {
      if (current()) {
        if (stats) stats.errors++;
        end?.(failureStatus(error));
        end = undefined;
      }
      return [];
    } finally {
      end?.();
      if (eligible && token.isCancellationRequested && stats) stats.cancelled++;
      listener.dispose();
    }
  }
}

export function activate(ctx: vs.ExtensionContext) {
  const provider = new Provider(ctx.secrets);
  const reset = () => provider.invalidate();
  const runtime = provider.runtime;
  ctx.subscriptions.push(runtime);
  let output: vs.OutputChannel | undefined;
  let diagnosticRun = 0;
  registerCommands(
    ctx,
    () => runtime.dashboard(),
    runtime,
    () => provider.instructions.open(runtime.config, runtime.paused === true, reset),
    () => provider.cancelPending(),
    async () => {
      const run = ++diagnosticRun;
      if (!runtime.config) {
        runtime.reload(false, false);
        register();
      }
      const report = await diagnosticReport(ctx, runtime);
      if (run === diagnosticRun) {
        if (!output) {
          output = vs.window.createOutputChannel("OpenInline Diagnostics");
          ctx.subscriptions.push(output);
        }
        output.replace(report + "\n");
        output.show(true);
      }
      return report;
    },
  );
  let registration: vs.Disposable | undefined;
  let registered = "";
  function register() {
    const languages = languageIds(runtime.config);
    const key = JSON.stringify(languages);
    if (key === registered) return;
    registration?.dispose();
    registration = languages.length
      ? vs.languages.registerInlineCompletionItemProvider(
          languages.map((language) => ({ language, scheme: "file" })),
          provider,
        )
      : undefined;
    registered = key;
  }
  register();
  const watcher = vs.workspace.createFileSystemWatcher("**/*.{go,mod,sum,work}");
  const definitionsChanged = () => provider.definitionsChanged();
  ctx.subscriptions.push(
    vs.commands.registerCommand("openInline.recordAcceptance", (length: number) =>
      provider.accepted(length),
    ),
    { dispose: () => registration?.dispose() },
    vs.workspace.onDidChangeTextDocument((e) => {
      if (!e.contentChanges.length) return;
      if (e.document === vs.window.activeTextEditor?.document)
        provider.invalidate(e.document, e.contentChanges);
      else if (
        e.document.languageId === "go" ||
        /^(?:go\.(?:mod|sum|work)|go\.work\.sum)$/.test(basename(e.document.fileName))
      )
        definitionsChanged();
    }),
    vs.workspace.onDidCloseTextDocument((doc) => {
      if (doc === vs.window.activeTextEditor?.document) reset();
      else if (doc.languageId === "go") definitionsChanged();
    }),
    vs.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("openInline")) {
        runtime.reload();
        register();
      } else if (
        e.affectsConfiguration("files.exclude") ||
        e.affectsConfiguration("search.exclude")
      )
        reset();
    }),
    vs.workspace.onDidChangeWorkspaceFolders(reset),
    vs.window.onDidChangeTextEditorSelection((e) => provider.moved(e.textEditor)),
    vs.window.onDidChangeActiveTextEditor(() => {
      reset();
      runtime.focus();
    }),
    ctx.secrets.onDidChange(() => {
      runtime.reload(true);
      register();
    }),
    watcher,
    watcher.onDidCreate(definitionsChanged),
    watcher.onDidDelete(definitionsChanged),
    watcher.onDidChange(definitionsChanged),
    { dispose: reset },
  );
  return Object.freeze({
    metrics: () => (runtime.config?.metrics ? runtime.stats.summary() : "off"),
    status: () => runtime.state,
  });
}
