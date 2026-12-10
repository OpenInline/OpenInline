import * as vs from "vscode";
import { readPower, type Power } from "./power";
import { modelFor, settings, secretName, section } from "./settings";
import { warmUp } from "./transport";
import { rulesFor } from "./languages";
import { Metrics } from "./metrics";

export class Runtime {
  stats = new Metrics();
  config?: ReturnType<typeof settings>;
  private power: Power = "unknown";
  private bar = vs.window.createStatusBarItem("openInline", vs.StatusBarAlignment.Right, 50);
  private panel?: vs.WebviewPanel;
  private refresh?: NodeJS.Timeout;
  private timer?: NodeJS.Timeout;
  private warm?: { model: string; controller: AbortController };
  private warmed = new Set<string>();
  private epoch = 0;
  private active = 0;
  private failed = false;
  constructor(
    private secrets: vs.SecretStorage,
    private reset: () => void,
  ) {
    this.bar.name = "OpenInline";
    this.bar.command = "openInline.toggle";
    this.reload();
  }
  get paused() {
    return this.config?.pauseOnBattery && this.power !== "ac";
  }
  get state() {
    if (!this.config) return "Invalid settings";
    if (!this.config.enabled) return "Disabled";
    if (!modelFor(this.config, this.supportedEditor())) return "Select model";
    if (this.paused)
      return this.power === "battery" ? "Paused on battery" : "Paused · power unknown";
    if (this.active) return "Generating";
    if (this.warm) return "Warming up";
    if (this.failed) return "Disconnected";
    return this.config.autoTrigger ? "Enabled" : "Manual";
  }
  private supportedEditor() {
    const doc = vs.window.activeTextEditor?.document;
    return doc && rulesFor(doc.languageId, this.config);
  }
  private render() {
    const state = this.state;
    this.bar.text =
      (this.active || this.warm
        ? "$(sync~spin) "
        : this.failed || !this.config
          ? "$(warning) "
          : "$(code) ") +
      "OpenInline: " +
      state;
    this.bar.tooltip =
      "OpenInline — " +
      state +
      ". Click to toggle autocomplete." +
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
  connection(ok: boolean) {
    this.failed = !ok;
    this.render();
  }
  start() {
    const epoch = this.epoch;
    this.active++;
    this.render();
    return (ok?: boolean) => {
      if (epoch !== this.epoch) return;
      this.active--;
      if (ok !== undefined) this.failed = !ok;
      this.render();
    };
  }
  reload(secret = false) {
    this.epoch++;
    this.active = 0;
    this.failed = false;
    clearInterval(this.timer);
    this.warm?.controller.abort();
    this.warm = undefined;
    const previous = this.config;
    this.reset();
    try {
      this.config = settings();
    } catch {
      this.config = undefined;
    }
    if (
      secret ||
      previous?.base !== this.config?.base ||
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
      const poll = async () => {
        const next = await readPower();
        if (epoch !== this.epoch) return;
        this.power = next;
        if (this.paused) {
          this.reset();
          this.warm?.controller.abort();
          this.warmed.clear();
        }
        this.focus();
      };
      this.timer = setInterval(poll, 30000);
      void poll();
    }
    this.focus();
  }
  focus() {
    const cfg = this.config;
    const rules = this.supportedEditor();
    const model = cfg && rules && modelFor(cfg, rules);
    if (this.warm && this.warm.model !== model) {
      this.warm.controller.abort();
      this.warm = undefined;
    }
    this.render();
    if (
      !vs.workspace.isTrusted ||
      !cfg?.enabled ||
      !cfg.warmUpModel ||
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
        );
        if (!controller.signal.aborted) {
          this.warmed.add(model);
          this.failed = false;
        }
      } catch {
        if (!controller.signal.aborted) this.failed = true;
      } finally {
        if (this.warm?.controller === controller) {
          this.warm = undefined;
          this.render();
        }
      }
    })();
  }
  dispose() {
    this.epoch++;
    clearInterval(this.timer);
    clearInterval(this.refresh);
    this.warm?.controller.abort();
    this.panel?.dispose();
    this.bar.dispose();
  }
}
