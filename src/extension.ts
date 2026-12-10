import * as vs from "vscode";
import { basename } from "node:path";
import { ContextIndex, excluded } from "./context";
import { languageIds, rulesFor } from "./languages";
import { processCompletion } from "./completion";
import { promptFor, windowFor } from "./fim";
import { maxFileBytes, permitted } from "./scope";
import { Session } from "./session";
import { complete } from "./transport";
import { registerCommands, secretName } from "./settings";
import { Runtime } from "./runtime";
import { setTimeout as sleep } from "node:timers/promises";

class Provider implements vs.InlineCompletionItemProvider {
  private session = new Session();
  private index = new ContextIndex();
  private revision = 0;
  readonly runtime: Runtime;
  private credential?: Thenable<string | undefined>;
  private activeUri?: string;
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
    const cfg = this.runtime.config;
    const manual = context.triggerKind === vs.InlineCompletionTriggerKind.Invoke;
    if (!cfg?.enabled || !cfg.model || this.runtime.paused || (!manual && !cfg.autoTrigger))
      return [];
    const rules = rulesFor(doc.languageId, cfg);
    if (!rules) return [];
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
    try {
      if (
        excluded(doc, folder, cfg.exclude) ||
        !(await permitted(folder.uri.fsPath, doc.uri.fsPath, doc.languageId)) ||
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
      eligible = true;
      if (stats) stats.calls++;
      if (!manual && cfg.debounceMs)
        await sleep(cfg.debounceMs, undefined, { signal: cancel.signal });
      if (!current()) return [];
      end = this.runtime.start();
      const gap = windowFor(
        { left, right },
        cfg.context,
        cfg.prefixCharacters,
        cfg.suffixCharacters,
      );
      const scope = JSON.stringify([
        folder.uri.toString(),
        this.activeUri,
        doc.languageId,
        cfg,
        selected?.text,
      ]);

      const suggestion = await this.session.suggest(
        { scope, left, right },
        cancel.signal,
        async (signal, progress) => {
          const start = performance.now();
          const [snippets, key] = await Promise.all([
            rules === "go" &&
            cfg.definitions &&
            !selected &&
            (cfg.template !== "custom" || cfg.customTemplate.includes("{{context}}"))
              ? this.index.gather(doc, folder, gap.left, offset, cfg.exclude, cfg.lookupMs)
              : [],
            this.apiKey(cfg.base),
          ]);
          signal.throwIfAborted();
          const prompt = promptFor(
            gap,
            cfg.template,
            snippets,
            basename(doc.fileName),
            cfg.customTemplate,
          );
          const ready = performance.now();
          if (stats) {
            if (snippets.length) stats.withDefinitions++;
            stats.contextMs += ready - start;
            stats.bytes += Buffer.byteLength(prompt);
          }
          const timeout = new AbortController();
          const timer = setTimeout(() => timeout.abort(), cfg.timeoutMs);
          let raw = "",
            suggestionText = "";
          try {
            const request = AbortSignal.any([signal, timeout.signal]);
            for await (const part of complete(
              { base: cfg.base, key, allowRemote: cfg.allowRemote },
              cfg.model,
              prompt,
              request,
              cfg,
            )) {
              raw += part.slice(0, 4097 - raw.length);
              const result = processCompletion(gap, raw, cfg.multiline, rules);
              suggestionText = result.text;
              progress(suggestionText);
              if (result.stop) break;
            }
            return suggestionText;
          } finally {
            clearTimeout(timer);
            if (stats) stats.networkMs += performance.now() - ready;
          }
        },
        (kind) => {
          if (stats) stats[kind]++;
        },
        cfg.completionCache,
      );
      if (!current()) return [];
      end(true);
      end = undefined;
      if (!suggestion.trim()) return [];
      if (stats) stats.offer(performance.now() - started);
      const item = new vs.InlineCompletionItem((selected?.text ?? "") + suggestion, range);
      if (stats) {
        item.command = {
          command: "openInline.recordAcceptance",
          title: "Count accepted completion",
          arguments: [suggestion.length],
        };
      }
      return [item];
    } catch {
      if (current()) {
        if (stats) stats.errors++;
        end?.(false);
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
  registerCommands(
    ctx,
    () => runtime.dashboard(),
    (ok) => runtime.connection(ok),
  );
  let registration: vs.Disposable | undefined;
  let registered = "";
  function register() {
    const languages = languageIds(runtime.config);
    const key = JSON.stringify(languages);
    if (key === registered) return;
    registration?.dispose();
    registration = vs.languages.registerInlineCompletionItemProvider(
      languages.map((language) => ({ language, scheme: "file" })),
      provider,
    );
    registered = key;
  }
  register();
  const watcher = vs.workspace.createFileSystemWatcher("**/*.{go,mod,sum,work}");
  ctx.subscriptions.push(
    vs.commands.registerCommand("openInline.recordAcceptance", (length: number) =>
      provider.accepted(length),
    ),
    { dispose: () => registration?.dispose() },
    vs.workspace.onDidChangeTextDocument((e) => {
      if (e.contentChanges.length && rulesFor(e.document.languageId, runtime.config))
        provider.invalidate(e.document);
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
    vs.window.onDidChangeActiveTextEditor(() => {
      reset();
      runtime.focus();
    }),
    ctx.secrets.onDidChange(() => {
      runtime.reload(true);
      register();
    }),
    watcher,
    watcher.onDidCreate(reset),
    watcher.onDidDelete(reset),
    watcher.onDidChange(reset),
    { dispose: reset },
  );
  return Object.freeze({
    metrics: () => (runtime.config?.metrics ? runtime.stats.summary() : "off"),
    status: () => runtime.state,
  });
}
