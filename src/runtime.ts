import { ResponsesSocket } from "./responsesSocket";
import * as vs from "vscode";
import { readPower, type Power } from "./power";
import { read, settings, type Settings, readCredential, section, SettingError } from "./settings";
import { failureStatus, type RequestResult, warmUp } from "./transport";
import {
  activeRoutes,
  canSelectModel,
  languageSupportIssue,
  modelFor,
  rulesFor,
  supportedRules,
} from "./languages";
import { dashboardHtml, sortModes, DashboardView } from "./dashboard";
import { Metrics } from "./metrics";

// Ignore short requests and bridge short gaps between consecutive requests.
const spinnerDelayMs = 250;

function modelLabel(model: string) {
  // Keep both the family and the suffix that distinguishes variants.
  const chars = Array.from(model);
  const label =
    chars.length > 36 ? chars.slice(0, 16).join("") + "…" + chars.slice(-19).join("") : model;
  // VS Code interprets $(name) in status bar text as an icon.
  return label.replaceAll("$(", "$\u200b(");
}

export class Runtime {
  stats = new Metrics();
  config?: Settings;
  settingsIssue?: string;

  private power: Power = "unknown";
  private readonly bar = vs.window.createStatusBarItem(
    "openInline",
    vs.StatusBarAlignment.Right,
    50,
  );
  private modelBar?: vs.StatusBarItem;
  private modelDetail = "";
  private panel?: vs.WebviewPanel;
  private readonly view = new DashboardView();
  private refresh?: NodeJS.Timeout;

  private powerTimer?: NodeJS.Timeout;
  private warm?: { model: string; controller: AbortController; superseded?: boolean };
  private readonly warmed = new Set<string>();

  private epoch = 0;
  private active = 0;
  private spinning = false;
  private spinnerTimer?: NodeJS.Timeout;
  private discoveryFailure?: ReturnType<typeof failureStatus>;
  private readonly generationFailures = new Map<string, ReturnType<typeof failureStatus>>();
  private readonly warmFailures = new Map<string, ReturnType<typeof failureStatus>>();
  readonly socket = new ResponsesSocket();
  private configuration = new AbortController();

  constructor(
    private readonly secrets: vs.SecretStorage,
    private readonly reset: (reason: "configuration" | "power") => void,
    private readonly hasGoal: () => boolean = () => false,
  ) {
    this.bar.name = "OpenInline";
    this.reload();
  }

  get configurationSignal() {
    return this.configuration.signal;
  }

  private get failure() {
    if (!this.config) return;
    const model = modelFor(this.config, this.supportedEditor());
    return (
      this.generationFailures.get(model) ?? this.warmFailures.get(model) ?? this.discoveryFailure
    );
  }

  get paused() {
    return this.config?.pauseOnBattery && this.power !== "ac";
  }

  get state() {
    if (!this.config) return "Invalid settings";
    if (!this.config.enabled) return "Disabled";

    // Diagnostics can run in files where the status item is hidden.
    const language = vs.window.activeTextEditor?.document.languageId;
    if (language) {
      if (!canSelectModel(language, this.config)) return "Language not enabled";
      const issue = languageSupportIssue(language, this.config);
      if (issue) return issue.status;
    }
    if (!modelFor(this.config, language)) {
      return activeRoutes(this.config).size ? "No model assigned" : "Select model";
    }
    if (this.paused) {
      return this.power === "battery" ? "Paused on battery" : "Paused · power unknown";
    }

    return this.active ? "Generating" : this.idleState;
  }

  private get idleState() {
    if (this.warm) return "Warming up";
    return this.failure ?? (this.config?.autoTrigger ? "Enabled" : "Manual");
  }

  private supportedEditor() {
    const language = vs.window.activeTextEditor?.document.languageId;
    if (!language) return;
    if (supportedRules(language, this.config)) return language;
    // Keep a saved but inactive selection reachable without adding a status
    // item to every unsupported editor.
    if (this.config && Object.hasOwn(this.config.languageModels, language)) return language;
  }

  private resetSpinner() {
    clearTimeout(this.spinnerTimer);
    this.spinnerTimer = undefined;
    this.spinning = false;
  }

  private updateSpinner(state: string) {
    const generating = state === "Generating";
    if (!generating && state !== "Enabled" && state !== "Manual") {
      this.resetSpinner();
      return;
    }

    if (generating === this.spinning) {
      clearTimeout(this.spinnerTimer);
      this.spinnerTimer = undefined;
    } else if (!this.spinnerTimer) {
      this.spinnerTimer = setTimeout(() => {
        this.spinnerTimer = undefined;
        this.spinning = generating;
        this.render();
      }, spinnerDelayMs);
    }
  }

  private render() {
    const state = this.state;
    this.updateSpinner(state);

    // Keep the label width stable while the tooltip reports the live state.
    const label = state === "Generating" ? this.idleState : state;
    let icon = "$(code)";
    if (this.spinning || label === "Warming up") {
      icon = "$(sync~spin)";
    } else if (this.failure || !this.config) {
      icon = "$(warning)";
    }

    const goal = this.hasGoal();
    const text = icon + " OpenInline: " + label + (goal ? " $(target)" : "");
    if (this.bar.text !== text) this.bar.text = text;
    this.bar.command = this.config ? "openInline.quickSettings" : "openInline.diagnostics";
    this.bar.tooltip = this.settingsIssue
      ? this.settingsIssue + " Click to run diagnostics."
      : "OpenInline — " +
        state +
        this.modelDetail +
        (goal ? "\nSession goal active for this file." : "") +
        "\nClick for quick settings." +
        (this.config?.allowRemote ? " Remote HTTPS is allowed." : "");

    if (this.supportedEditor()) {
      this.bar.show();
    } else {
      this.bar.hide();
    }
  }

  private updateModelIndicator(language?: string, model?: string) {
    const id = model?.replace(/[\r\n\t]/g, " ");
    this.modelDetail = id ? "\nModel for " + language + " · " + id : "";
    if (!id || !this.config?.showModelInStatusBar) {
      this.modelBar?.hide();
      return;
    }

    if (!this.modelBar) {
      this.modelBar = vs.window.createStatusBarItem(
        "openInline.activeModel",
        vs.StatusBarAlignment.Right,
        49,
      );
      this.modelBar.name = "OpenInline Active Model";
      this.modelBar.command = "openInline.quickSettings";
    }
    this.modelBar.text = "$(server) " + modelLabel(id);
    this.modelBar.tooltip = "OpenInline" + this.modelDetail + "\nClick for quick settings.";
    this.modelBar.show();
  }

  dashboard() {
    if (!this.panel) {
      this.panel = vs.window.createWebviewPanel(
        "openInline.performance",
        "OpenInline Performance",
        { viewColumn: vs.ViewColumn.Beside, preserveFocus: true },
        {
          enableScripts: false,
          localResourceRoots: [],
          enableCommandUris: [
            "openInline.dashboardAction",
            "openInline.sortStats",
            "openInline.resetStats",
            "openInline.exportStats",
          ],
        },
      );
      this.panel.onDidDispose(() => {
        this.panel = undefined;
        this.stats.activity.resume();
        clearInterval(this.refresh);
      });
      this.panel.onDidChangeViewState(() => this.refreshDashboard());
    } else {
      this.panel.reveal(undefined, true);
    }

    this.refreshDashboard();
  }

  private refreshDashboard() {
    clearInterval(this.refresh);
    if (!this.panel?.visible) return;

    this.updatePanel();
    this.refresh = setInterval(() => this.updatePanel(), 1000);
  }

  private updatePanel() {
    if (!this.panel) return;

    const html = this.panel.visible
      ? dashboardHtml(this.config?.metrics ? this.stats : undefined, this.view)
      : "";
    if (this.panel.webview.html !== html) this.panel.webview.html = html;
  }

  dashboardAction(action: unknown) {
    if (!this.panel?.visible || !this.config?.metrics) return;
    this.view.select(action, this.stats.activity);
    this.updatePanel();
  }

  async manageStats(action: "sort" | "reset" | "export") {
    if (!this.config?.metrics) {
      void vs.window.showInformationMessage(
        "Enable openInline.metrics to collect session statistics.",
      );
      return;
    }
    const current = this.stats;
    const signal = this.configurationSignal;
    const stillCurrent = () => !signal.aborted && current === this.stats;

    if (action === "sort") {
      const choice = await vs.window.showQuickPick(sortModes, {
        title: "Sort model and language comparisons",
      });
      const sort = sortModes.find((mode) => mode === choice);
      if (sort && stillCurrent()) {
        this.view.sort = sort;
        this.view.tab = "Models & Languages";
        this.dashboard();
      }
    } else if (action === "reset") {
      const confirmed = await vs.window.showWarningMessage(
        "Clear session statistics and recent activity?",
        { modal: true },
        "Reset",
      );
      if (confirmed === "Reset" && stillCurrent()) {
        this.resetStats(this.config.metricsHistorySize);
        this.updatePanel();
      }
    } else {
      const target = await vs.window.showSaveDialog({
        title: "Export OpenInline statistics without model or language names",
        filters: { JSON: ["json"] },
        saveLabel: "Export statistics",
      });
      if (!target || !stillCurrent() || !this.config?.metrics) return;
      await vs.workspace.fs.writeFile(
        target,
        Buffer.from(JSON.stringify(current.anonymized(), null, 2) + "\n"),
      );
    }
  }

  connection(result: RequestResult) {
    this.discoveryFailure = result === true ? undefined : result;
    this.render();
  }

  start(model: string) {
    const epoch = this.epoch;
    this.active++;
    this.render();

    return (result?: RequestResult) => {
      if (epoch !== this.epoch) return;
      this.active--;
      if (result !== undefined) {
        if (this.warm?.model === model) this.warm.superseded = true;
        this.warmFailures.delete(model);
        if (result === true) {
          this.generationFailures.delete(model);
          this.discoveryFailure = undefined;
        } else {
          this.generationFailures.set(model, result);
        }
      }
      this.render();
    };
  }

  reload(secret = false, allowWarmUp = true) {
    this.epoch++;
    this.active = 0;
    this.resetSpinner();
    this.socket.reset();
    this.configuration.abort();
    this.configuration = new AbortController();
    this.discoveryFailure = undefined;
    this.generationFailures.clear();
    this.warmFailures.clear();
    clearInterval(this.powerTimer);
    this.warm?.controller.abort();
    this.warm = undefined;

    const previous = this.config;
    this.reset("configuration");
    try {
      this.config = settings();
      this.settingsIssue = undefined;
    } catch (error) {
      this.settingsIssue =
        error instanceof SettingError ? error.message : "Unable to read OpenInline User Settings.";
      this.config = undefined;
    }

    this.retainWarmModels(previous, secret);
    this.syncMetrics(previous);
    this.updatePanel();

    this.power = "unknown";
    if (this.config?.pauseOnBattery) this.monitorPower(allowWarmUp);
    this.focus(allowWarmUp);
  }

  private resetStats(historySize: number) {
    // An in-flight request can still hold the old counters.
    this.stats.activity.clear();
    this.stats = new Metrics();
    this.stats.activity.resize(historySize);
  }

  private syncMetrics(previous?: Settings) {
    const enabled = vs.workspace.getConfiguration(section).inspect("metrics")?.globalValue === true;
    if (!enabled || previous?.metrics === false) {
      this.resetStats(enabled ? (this.config?.metricsHistorySize ?? 0) : 0);
      return;
    }

    // Honor changes to the limit even when an unrelated setting is invalid.
    try {
      this.stats.activity.resize(
        this.config?.metricsHistorySize ?? read<number>("metricsHistorySize"),
      );
    } catch {
      // Keep the previous bound until the size itself is valid again.
    }
  }

  private retainWarmModels(previous: Settings | undefined, secret: boolean) {
    if (
      secret ||
      previous?.base !== this.config?.base ||
      previous?.apiMode !== this.config?.apiMode ||
      !this.config?.enabled ||
      !this.config.warmUpModel
    ) {
      this.warmed.clear();
      return;
    }

    const active = new Set(activeRoutes(this.config).values());
    for (const model of this.warmed) {
      if (!active.has(model)) {
        this.warmed.delete(model);
      }
    }
  }

  private monitorPower(allowWarmUp: boolean) {
    const epoch = this.epoch;
    const poll = async (warmOnPowerChange = true) => {
      const next = await readPower();
      if (epoch !== this.epoch) return;

      this.power = next;
      if (this.paused) {
        this.reset("power");
        this.warm?.controller.abort();
        this.warmed.clear();
      }
      this.focus(warmOnPowerChange);
    };

    this.powerTimer = setInterval(poll, 30_000);
    void poll(allowWarmUp);
  }

  focus(allowWarmUp = true) {
    const cfg = this.config;
    const language = vs.window.activeTextEditor?.document.languageId;
    const model =
      cfg?.enabled && language && rulesFor(language, cfg) ? modelFor(cfg, language) : undefined;

    this.updateModelIndicator(language, model);

    if (this.warm && this.warm.model !== model) {
      this.warm.controller.abort();
      this.warm = undefined;
    }
    this.render();

    if (
      !allowWarmUp ||
      !vs.workspace.isTrusted ||
      !cfg?.enabled ||
      !cfg.warmUpModel ||
      cfg.apiMode === "responses" ||
      cfg.apiMode === "anthropic" ||
      !model ||
      this.paused ||
      this.warmed.has(model) ||
      this.warm
    ) {
      return;
    }
    void this.warmModel(cfg, model);
  }

  private async warmModel(cfg: Settings, model: string) {
    const controller = new AbortController();
    this.warm = { model, controller };
    this.render();

    try {
      const key = await readCredential(this.secrets, cfg.base);
      controller.signal.throwIfAborted();

      await warmUp(
        { base: cfg.base, allowRemote: cfg.allowRemote, key },
        model,
        AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
        cfg.metrics ? this.stats.price.start(model, false, cfg) : undefined,
      );

      if (!controller.signal.aborted) {
        this.warmed.add(model);
        this.warmFailures.delete(model);
      }
    } catch (error) {
      if (!controller.signal.aborted && !this.warm?.superseded) {
        this.warmFailures.set(model, failureStatus(error));
      }
    } finally {
      if (this.warm?.controller === controller) {
        this.warm = undefined;
        this.render();
      }
    }
  }

  dispose() {
    this.socket.reset();
    this.configuration.abort();
    this.epoch++;
    this.resetSpinner();
    clearInterval(this.powerTimer);
    clearInterval(this.refresh);
    this.warm?.controller.abort();
    this.warm = undefined;
    this.panel?.dispose();
    this.modelBar?.dispose();
    this.bar.dispose();
  }
}
