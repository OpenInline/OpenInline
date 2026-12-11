import * as vs from "vscode";
import { readPower, type Power } from "./power";
import { modelFor, settings, secretName, section, SettingError } from "./settings";
import { failureStatus, type RequestResult, warmUp } from "./transport";
import { rulesFor, supportedRules } from "./languages";
import { Metrics } from "./metrics";

export class Runtime {
  stats = new Metrics();
  config?: ReturnType<typeof settings>;
  settingsIssue?: string;
  private power: Power = "unknown";
  private bar = vs.window.createStatusBarItem("openInline", vs.StatusBarAlignment.Right, 50);
  private panel?: vs.WebviewPanel;
  private refresh?: NodeJS.Timeout;
  private timer?: NodeJS.Timeout;
  private warm?: { model: string; controller: AbortController; superseded?: boolean };
  private warmed = new Set<string>();
  private epoch = 0;
  private active = 0;
  private discoveryFailure?: ReturnType<typeof failureStatus>;
  private readonly generationFailures = new Map<string, ReturnType<typeof failureStatus>>();
  private readonly warmFailures = new Map<string, ReturnType<typeof failureStatus>>();
  private configuration = new AbortController();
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
  constructor(
    private secrets: vs.SecretStorage,
    private reset: () => void,
  ) {
    this.bar.name = "OpenInline";
    this.reload();
  }
  get paused() {
    return this.config?.pauseOnBattery && this.power !== "ac";
  }
  get state() {
    if (!this.config) return "Invalid settings";
    if (!this.config.enabled) return "Disabled";
    const rules = this.supportedEditor();
    if (rules === "markdown" ? !this.config.markdown : !this.config.code)
      return rules === "markdown" ? "Markdown off" : "Code off";
    if (!modelFor(this.config, rules)) return "Select model";
    if (this.paused)
      return this.power === "battery" ? "Paused on battery" : "Paused · power unknown";
    if (this.active) return "Generating";
    if (this.warm) return "Warming up";
    if (this.failure) return this.failure;
    return this.config.autoTrigger ? "Enabled" : "Manual";
  }
  private supportedEditor() {
    const doc = vs.window.activeTextEditor?.document;
    return doc && supportedRules(doc.languageId, this.config);
  }
  private render() {
    const state = this.state;
    this.bar.text =
      (this.active || this.warm
        ? "$(sync~spin) "
        : this.failure || !this.config
          ? "$(warning) "
          : "$(code) ") +
      "OpenInline: " +
      state;
    this.bar.command = this.config ? "openInline.quickSettings" : "openInline.diagnostics";
    this.bar.tooltip = this.settingsIssue
      ? this.settingsIssue + " Click to run diagnostics."
      : "OpenInline — " +
        state +
        ". Click for quick settings." +
        (this.config?.allowRemote ? " Remote HTTPS is allowed." : "");
    if (this.supportedEditor()) this.bar.show();
    else this.bar.hide();
  }
  dashboard() {
    if (!this.panel) {
      const panel = (this.panel = vs.window.createWebviewPanel(
        "openInline.performance",
        "OpenInline Performance",
        { viewColumn: vs.ViewColumn.Beside, preserveFocus: true },
        { enableScripts: false, localResourceRoots: [] },
      ));
      panel.onDidDispose(() => {
        this.panel = undefined;
        clearInterval(this.refresh);
      });
      this.refresh = setInterval(() => this.updatePanel(), 1000);
    } else this.panel.reveal(undefined, true);
    this.updatePanel();
  }
  private updatePanel() {
    if (this.panel) {
      const html = this.stats.html(!!this.config?.metrics);
      if (this.panel.webview.html !== html) this.panel.webview.html = html;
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
        } else this.generationFailures.set(model, result);
      }
      this.render();
    };
  }
  reload(secret = false, allowWarmUp = true) {
    this.epoch++;
    this.active = 0;
    this.configuration.abort();
    this.configuration = new AbortController();
    this.discoveryFailure = undefined;
    this.generationFailures.clear();
    this.warmFailures.clear();
    clearInterval(this.timer);
    this.warm?.controller.abort();
    this.warm = undefined;
    const previous = this.config;
    this.reset();
    try {
      this.config = settings();
      this.settingsIssue = undefined;
    } catch (error) {
      this.settingsIssue =
        error instanceof SettingError ? error.message : "Unable to read OpenInline User Settings.";
      this.config = undefined;
    }
    if (
      secret ||
      previous?.base !== this.config?.base ||
      previous?.apiMode !== this.config?.apiMode ||
      !this.config?.enabled ||
      !this.config.warmUpModel
    ) {
      this.warmed.clear();
    } else {
      for (const model of this.warmed) {
        if (model !== this.config.model && model !== this.config.markdownModel)
          this.warmed.delete(model);
      }
    }
    if (vs.workspace.getConfiguration(section).inspect("metrics")?.globalValue !== true)
      this.stats = new Metrics();
    this.updatePanel();
    this.power = "unknown";
    if (this.config?.pauseOnBattery) {
      const epoch = this.epoch;
      const poll = async (warmOnPowerChange = true) => {
        const next = await readPower();
        if (epoch !== this.epoch) return;
        this.power = next;
        if (this.paused) {
          this.reset();
          this.warm?.controller.abort();
          this.warmed.clear();
        }
        this.focus(warmOnPowerChange);
      };
      this.timer = setInterval(poll, 30000);
      void poll(allowWarmUp);
    }
    this.focus(allowWarmUp);
  }
  focus(allowWarmUp = true) {
    const cfg = this.config;
    const doc = vs.window.activeTextEditor?.document;
    const rules = doc && rulesFor(doc.languageId, cfg);
    const model = cfg && rules && modelFor(cfg, rules);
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
      !model ||
      this.paused ||
      this.warmed.has(model) ||
      this.warm
    )
      return;
    const controller = new AbortController();
    this.warm = { model, controller };
    this.render();
    void (async () => {
      try {
        const key = await this.secrets.get(secretName(cfg.base));
        controller.signal.throwIfAborted();
        await warmUp(
          { base: cfg.base, allowRemote: cfg.allowRemote, key },
          model,
          AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
          cfg.metrics ? this.stats.price.start(model, false, cfg) : undefined,
        );
        if (!controller.signal.aborted) {
          this.warmed.add(model);
          this.warmFailures.delete(model);
        }
      } catch (error) {
        if (!controller.signal.aborted && !this.warm?.superseded)
          this.warmFailures.set(model, failureStatus(error));
      } finally {
        if (this.warm?.controller === controller) {
          this.warm = undefined;
          this.render();
        }
      }
    })();
  }
  dispose() {
    this.configuration.abort();
    this.epoch++;
    clearInterval(this.timer);
    clearInterval(this.refresh);
    this.warm?.controller.abort();
    this.panel?.dispose();
    this.bar.dispose();
  }
}
