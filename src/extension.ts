import * as vs from "vscode";
import { basename } from "node:path";
import { registerCommands } from "./commands";
import { diagnosticReport } from "./diagnostics";
import { additionalLanguageForPath, additionalWatchPattern, languageIds } from "./languages";
import { savingSetup } from "./guidedSetup";
import { showStartupNotice } from "./notifications";
import { Portions } from "./portions";
import { Provider } from "./provider";

export function activate(ctx: vs.ExtensionContext) {
  const portions = new Portions();
  const provider = new Provider(ctx.secrets, portions);
  const reset = () => provider.invalidate();
  const runtime = provider.runtime;
  ctx.subscriptions.push(runtime);

  let output: vs.OutputChannel | undefined;
  let diagnosticRun = 0;

  registerCommands(ctx, {
    runtime,
    setGoal: (clear) => provider.setGoal(clear),
    acceptPortion: () => portions.advance(),
    undoPortion: () => portions.back(),
    setupSaved: () => runtime.focus(),
    stats: () => runtime.dashboard(),
    manageStats: (action) => runtime.manageStats(action),
    completeOnce: (chooseModel) =>
      provider.instructions.open(runtime.config, runtime.paused === true, reset, chooseModel),
    cancelPending: () => provider.cancelPending(),
    lastCompletion: () => provider.lastCompletion(),
    diagnostics: async () => {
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
  });

  let registration: vs.Disposable | undefined;
  let registered = "";
  let additionalWatcher: vs.FileSystemWatcher | undefined;

  function changedSource(uri: vs.Uri) {
    const language = additionalLanguageForPath(uri.fsPath);
    if (language) provider.definitionsChanged(language);
  }

  function register() {
    const cfg = runtime.config;
    const watching = !!(
      cfg?.enabled &&
      cfg.code &&
      cfg.additionalLanguages &&
      cfg.additionalDefinitions
    );
    if (watching !== !!additionalWatcher) {
      additionalWatcher?.dispose();
      additionalWatcher = undefined;
      if (watching) {
        additionalWatcher = vs.workspace.createFileSystemWatcher(additionalWatchPattern);
        additionalWatcher.onDidCreate(changedSource);
        additionalWatcher.onDidChange(changedSource);
        additionalWatcher.onDidDelete(changedSource);
      }
    }
    const languages = languageIds(cfg);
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
  const definitionsChanged = () => provider.definitionsChanged("go");
  ctx.subscriptions.push(
    vs.commands.registerCommand("openInline.dismissSuggestion", () => {
      provider.dismiss();
      return vs.commands.executeCommand("editor.action.inlineSuggest.hide");
    }),
    vs.window.onDidChangeTextEditorVisibleRanges((e) =>
      portions.scrolled(e.textEditor, e.visibleRanges),
    ),
    vs.window.onDidChangeWindowState((state) => {
      if (!state.focused) provider.clearOffer();
    }),
    vs.commands.registerCommand("openInline.dashboardAction", (action: unknown) =>
      runtime.dashboardAction(action),
    ),
    vs.commands.registerCommand(
      "openInline.recordAcceptance",
      (length: number, routeId?: number, guard?: boolean) =>
        provider.accepted(length, routeId, guard),
    ),
    { dispose: () => registration?.dispose() },
    { dispose: () => additionalWatcher?.dispose() },
    vs.workspace.onDidChangeTextDocument((e) => {
      if (!e.contentChanges.length) return;
      if (e.document === vs.window.activeTextEditor?.document) {
        provider.invalidate(e.document, e.contentChanges);
      } else if (
        e.document.languageId === "go" ||
        /^(?:go\.(?:mod|sum|work)|go\.work\.sum)$/.test(basename(e.document.fileName))
      ) {
        definitionsChanged();
      } else if (additionalWatcher) {
        provider.definitionsChanged(e.document.languageId);
      }
    }),
    // Changing language mode reopens the document in the same editor.
    vs.workspace.onDidOpenTextDocument((doc) => {
      if (doc === vs.window.activeTextEditor?.document) runtime.focus();
    }),
    vs.workspace.onDidCloseTextDocument((doc) => provider.closed(doc)),
    vs.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("openInline")) {
        // Wait for the final model and language selections before warming.
        runtime.reload(false, !savingSetup());
        register();
      } else if (
        e.affectsConfiguration("files.exclude") ||
        e.affectsConfiguration("search.exclude")
      ) {
        reset();
      }
    }),
    vs.workspace.onDidChangeWorkspaceFolders(reset),
    vs.window.onDidChangeTextEditorSelection((e) => provider.moved(e.textEditor)),
    vs.window.onDidChangeActiveTextEditor(() => {
      provider.switchEditor();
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

  void showStartupNotice(ctx, runtime.config);

  return Object.freeze({
    metrics: () => (runtime.config?.metrics ? runtime.stats.summary() : "off"),
    metricsSnapshot: () => (runtime.config?.metrics ? runtime.stats.snapshot() : undefined),
    status: () => runtime.state,
  });
}
