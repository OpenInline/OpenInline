import * as vs from "vscode";
import { basename } from "node:path";
import { registerCommands } from "./commands";
import { diagnosticReport } from "./diagnostics";
import { languageIds } from "./languages";
import { offerSetup, savingSetup } from "./guidedSetup";
import { migrationHint, offerMigration } from "./migrations";
import { Provider } from "./provider";

export function activate(ctx: vs.ExtensionContext) {
  const provider = new Provider(ctx.secrets);
  const reset = () => provider.invalidate();
  const runtime = provider.runtime;
  ctx.subscriptions.push(runtime);

  let output: vs.OutputChannel | undefined;
  let diagnosticRun = 0;

  registerCommands(ctx, {
    runtime,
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
    vs.commands.registerCommand(
      "openInline.recordAcceptance",
      (length: number, routeId?: number, guard?: boolean) =>
        provider.accepted(length, routeId, guard),
    ),
    { dispose: () => registration?.dispose() },
    vs.workspace.onDidChangeTextDocument((e) => {
      if (!e.contentChanges.length) return;
      if (e.document === vs.window.activeTextEditor?.document) {
        provider.invalidate(e.document, e.contentChanges);
      } else if (
        e.document.languageId === "go" ||
        /^(?:go\.(?:mod|sum|work)|go\.work\.sum)$/.test(basename(e.document.fileName))
      ) {
        definitionsChanged();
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

  // Never stack onboarding on top of a settings migration.
  if (migrationHint()) void offerMigration(ctx.globalState);
  else if (runtime.config?.enabled) void offerSetup(ctx.globalState);

  return Object.freeze({
    metrics: () => (runtime.config?.metrics ? runtime.stats.summary() : "off"),
    metricsSnapshot: () => (runtime.config?.metrics ? runtime.stats.snapshot() : undefined),
    status: () => runtime.state,
  });
}
