import * as vs from "vscode";
import { basename } from "node:path";
import { ContextIndex, excluded } from "./context";
import { boundary, finish, promptFor, windowFor } from "./fim";
import { maxFileBytes, permitted } from "./scope";
import { Session } from "./session";
import { complete } from "./transport";
import { registerCommands, secretName, section, settings } from "./settings";

class Provider implements vs.InlineCompletionItemProvider {
  private session = new Session();
  private index = new ContextIndex();
  private revision = 0;
  private options?: ReturnType<typeof settings>;
  private credential?: Thenable<string | undefined>;
  private activeUri?: string;
  private counters = {
    calls: 0,
    fresh: 0,
    stream: 0,
    cache: 0,
    cancelled: 0,
    errors: 0,
    contextMs: 0,
    networkMs: 0,
    bytes: 0,
    offered: 0,
    accepted: 0,
    acceptedChars: 0,
    withDefinitions: 0,
  };

  constructor(private readonly secrets: vs.SecretStorage) {}

  // Settings and SecretStorage are shared across calls. Drop both on any
  // configuration or secret change before permitting another completion.
  reload() {
    this.options = undefined;
    this.credential = undefined;
    this.invalidate();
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

  metrics() {
    if (!settings().metrics)
      return "Enable Go Local FIM metrics in User Settings to count requests.";
    return Object.entries(this.counters)
      .map(([k, v]) => k + " " + Math.round(v))
      .join(" · ");
  }

  accepted(length: number) {
    if (this.enabledMetrics() && Number.isSafeInteger(length) && length > 0) {
      this.counters.accepted++;
      this.counters.acceptedChars += length;
    }
  }

  invalidate(doc?: vs.TextDocument) {
    this.index.clear();
    // An edit to the active file may be a typed-through suggestion. Session
    // compares both complete sides of the cursor before reusing anything.
    if (doc && doc.uri.toString() === this.activeUri) return;
    this.revision++;
    this.session.clear();
  }

  async provideInlineCompletionItems(
    doc: vs.TextDocument,
    pos: vs.Position,
    context: vs.InlineCompletionContext,
    token: vs.CancellationToken,
  ) {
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
    if (
      !vs.workspace.isTrusted ||
      !folder ||
      doc.uri.scheme !== "file" ||
      doc.languageId !== "go" ||
      !current()
    )
      return [];
    const cancel = new AbortController();
    const listener = token.onCancellationRequested(() => cancel.abort());
    try {
      const cfg = (this.options ??= settings());
      if (cfg.metrics) this.counters.calls++;
      if (
        !cfg.enabled ||
        !cfg.model ||
        excluded(doc, folder, cfg.exclude) ||
        !(await permitted(folder.uri.fsPath, doc.uri.fsPath)) ||
        !current()
      )
        return [];
      const selected = context.selectedCompletionInfo;
      if (selected && (!selected.range.isSingleLine || !selected.range.contains(pos))) return [];
      const range = selected?.range ?? new vs.Range(pos, pos);
      const source = doc.getText();
      if (Buffer.byteLength(source) > maxFileBytes) return [];
      const offset = doc.offsetAt(range.start);
      const left = source.slice(0, offset) + (selected?.text ?? "");
      const right = source.slice(doc.offsetAt(range.end));
      this.activeUri = doc.uri.toString();
      const gap = windowFor({ left, right }, cfg.context);
      const scope = JSON.stringify([folder.uri.toString(), this.activeUri, cfg, selected?.text]);
      const stats = cfg.metrics ? this.counters : undefined;
      const suggestion = await this.session.suggest(
        { scope, left, right },
        cancel.signal,
        async (signal, progress) => {
          const start = performance.now();
          const [snippets, key] = await Promise.all([
            cfg.definitions && !selected
              ? this.index.gather(doc, folder, gap.left, offset, cfg.exclude, cfg.lookupMs)
              : [],
            this.apiKey(cfg.base),
          ]);
          signal.throwIfAborted();
          const prompt = promptFor(gap, cfg.template, snippets, basename(doc.fileName));
          const ready = performance.now();
          if (stats) {
            if (snippets.length) stats.withDefinitions++;
            stats.contextMs += ready - start;
            stats.bytes += Buffer.byteLength(prompt);
          }
          const timeout = new AbortController();
          const timer = setTimeout(() => timeout.abort(), cfg.timeoutMs);
          let raw = "";
          try {
            const request = AbortSignal.any([signal, timeout.signal]);
            for await (const part of complete(
              { base: cfg.base, key },
              cfg.model,
              prompt,
              request,
            )) {
              raw += part;
              progress(finish(gap, raw));
              if (boundary(gap, raw)) break;
            }
            return finish(gap, raw);
          } finally {
            clearTimeout(timer);
            if (stats) stats.networkMs += performance.now() - ready;
          }
        },
        (kind) => {
          if (stats) stats[kind]++;
        },
      );
      if (!current() || !suggestion.trim()) return [];
      if (stats) stats.offered++;
      const item = new vs.InlineCompletionItem((selected?.text ?? "") + suggestion, range);
      if (stats) {
        item.command = {
          command: "goLocalFim.recordAcceptance",
          title: "Count accepted completion",
          arguments: [suggestion.length],
        };
      }
      return [item];
    } catch {
      if (this.enabledMetrics() && !token.isCancellationRequested) this.counters.errors++;
      return [];
    } finally {
      if (token.isCancellationRequested && this.enabledMetrics()) this.counters.cancelled++;
      listener.dispose();
    }
  }

  private enabledMetrics() {
    return vs.workspace.getConfiguration(section).get<boolean>("metrics", false);
  }
}

export function activate(ctx: vs.ExtensionContext) {
  const provider = new Provider(ctx.secrets);
  const reset = () => provider.invalidate();
  registerCommands(ctx, () => provider.metrics());
  const watcher = vs.workspace.createFileSystemWatcher("**/*.{go,mod,sum,work}");
  ctx.subscriptions.push(
    vs.commands.registerCommand("goLocalFim.recordAcceptance", (length: number) =>
      provider.accepted(length),
    ),
    vs.languages.registerInlineCompletionItemProvider({ language: "go", scheme: "file" }, provider),
    vs.workspace.onDidChangeTextDocument((e) => {
      if (e.contentChanges.length && e.document.languageId === "go")
        provider.invalidate(e.document);
    }),
    vs.workspace.onDidChangeConfiguration(() => provider.reload()),
    vs.workspace.onDidChangeWorkspaceFolders(reset),
    vs.window.onDidChangeActiveTextEditor(reset),
    ctx.secrets.onDidChange(() => provider.reload()),
    watcher,
    watcher.onDidCreate(reset),
    watcher.onDidDelete(reset),
    watcher.onDidChange(reset),
    { dispose: reset },
  );
  return Object.freeze({ metrics: () => provider.metrics() });
}
