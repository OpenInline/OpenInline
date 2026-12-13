import * as vs from "vscode";
import { canSelectModel, languageSupportIssue, modelFor, modelFallback } from "./languages";
import type { Settings } from "./settings";

type Switch = "enabled" | "code" | "markdown" | "autoTrigger";
type Action =
  | "completeWithInstructions"
  | "model"
  | "markdownModel"
  | "languageModel"
  | "switchToPreviousModel"
  | "timeoutMs"
  | "diagnostics"
  | "stats"
  | "settings";
interface Row extends vs.QuickPickItem {
  toggle?: Switch;
  action?: Action;
}

interface Previous {
  language?: string;
  from: string;
}

function rows(cfg: Settings, language?: string, previous?: Previous): Row[] {
  const group = (label: string) => ({ label, kind: vs.QuickPickItemKind.Separator });
  const toggle = (key: Switch, label: string, detail?: string): Row => ({
    label: (cfg[key] ? "$(check) " : "$(circle-large-outline) ") + label,
    description: cfg[key] ? "On" : "Off",
    toggle: key,
    detail,
  });
  const overrides: Row[] = [];
  const markdownModel = cfg.languageModels.markdown || cfg.markdownModel;
  if (language && language !== "markdown" && canSelectModel(language, cfg)) {
    const custom = Object.hasOwn(cfg.languageModels, language);
    overrides.push({
      label: "$(code) Model for " + language,
      description: custom ? modelFor(cfg, language) : "Use default",
      detail: languageSupportIssue(language, cfg)?.hint,
      action: "languageModel",
    });
  }
  const tools: Row[] = [];
  if (previous) {
    tools.push({
      label: "$(arrow-swap) Switch to Previous Model",
      description: (previous.language ?? "Default") + " → " + previous.from,
      action: "switchToPreviousModel",
    });
  }
  if (language === "go" || language === "markdown") {
    tools.push({
      label: "$(sparkle) Complete with Instructions",
      action: "completeWithInstructions",
    });
  }
  return [
    group("Suggestions"),
    toggle("enabled", "Autocomplete"),
    toggle("code", "Code"),
    toggle("markdown", "Markdown", "When on, sends nearby text and unsaved edits to your server."),
    toggle("autoTrigger", "Suggest while typing"),
    group("Models"),
    {
      label: "$(server) Default model",
      description: cfg.model || "Select a model",
      action: "model",
    },
    {
      label: "$(markdown) Markdown model",
      description: markdownModel || "Use default",
      detail: !cfg.markdown && markdownModel ? "Markdown suggestions are off." : undefined,
      action: "markdownModel",
    },
    ...overrides,
    group("Tools"),
    ...tools,
    { label: "$(watch) Request timeout", description: cfg.timeoutMs + " ms", action: "timeoutMs" },
    { label: "$(pulse) Run diagnostics", action: "diagnostics" },
    { label: "$(graph) Performance dashboard", action: "stats" },
    { label: "$(gear) Open settings", action: "settings" },
  ];
}

// Keep the menu open for switches. Close it before opening another picker.
export function quickSettings(
  cfg: Settings,
  language: string | undefined,
  update: (key: Switch, value: boolean) => Promise<Settings>,
  previous?: Previous,
): Promise<Action | undefined> {
  return new Promise((resolve, reject) => {
    const pick = vs.window.createQuickPick<Row>();
    const refresh = (current: typeof cfg, key?: Switch) => {
      pick.title = current.enabled ? "OpenInline" : "OpenInline · Autocomplete disabled";
      pick.items = rows(current, language, previous);
      const active = key && pick.items.find((item) => item.toggle === key);
      if (active) pick.activeItems = [active];
    };
    pick.placeholder = "Toggle suggestions or choose a setting";
    pick.matchOnDescription = true;
    let closed = false;
    pick.onDidHide(() => {
      closed = true;
      resolve(undefined);
      pick.dispose();
    });
    pick.onDidAccept(async () => {
      const row = pick.selectedItems[0] ?? pick.activeItems[0];
      if (!row || pick.busy) return;
      if (row.action) {
        resolve(row.action);
        pick.hide();
      } else if (row.toggle) {
        pick.busy = true;
        try {
          const key = row.toggle;
          cfg = await update(key, !cfg[key]);
          if (closed) return;
          refresh(cfg, key);
          pick.busy = false;
        } catch (error) {
          reject(error);
          pick.hide();
        }
      }
    });
    refresh(cfg);
    pick.show();
  });
}

interface ModelChoice extends vs.QuickPickItem {
  id?: string;
}

export async function pickModel(
  cfg: Settings,
  language: string | undefined,
  available: Set<string>,
  recent: string[],
) {
  const selected = modelFor(cfg, language);
  const choices: ModelChoice[] = [];
  if (language) {
    const fallback = modelFallback(cfg, language);
    choices.push({
      label:
        fallback.setting === "markdownModel" ? "Use saved Markdown model" : "Use default model",
      id: "",
      description: fallback.model,
    });
  }

  const add = (id: string) =>
    choices.push({ label: id, id, description: id === selected ? "Current" : "" });
  if (recent.length) {
    choices.push({ label: "Recently used", kind: vs.QuickPickItemKind.Separator });
    recent.forEach(add);
    if (recent.length < available.size) {
      choices.push({ label: "Other models", kind: vs.QuickPickItemKind.Separator });
    }
  }
  for (const id of available) {
    if (!recent.includes(id)) add(id);
  }

  const choice = await vs.window.showQuickPick(choices, {
    title: language
      ? "Select a model for " + (language === "markdown" ? "Markdown" : language)
      : "Select a completion model",
  });
  return choice?.id;
}
