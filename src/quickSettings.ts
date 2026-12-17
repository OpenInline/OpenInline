import * as vs from "vscode";
import {
  builtInRules,
  canSelectModel,
  languageSupportIssue,
  modelFor,
  modelFallback,
  modelLanguages,
  rulesFor,
} from "./languages";
import type { Settings } from "./settings";

type Switch = "enabled" | "code" | "markdown" | "autoTrigger";
type Action =
  | "setSessionGoal"
  | "completeWithInstructions"
  | "completeWithAnotherModel"
  | "model"
  | "markdownModel"
  | "languageModel"
  | "tuneLanguage"
  | "resetModel"
  | "switchToPreviousModel"
  | "timeoutMs"
  | "diagnostics"
  | "stats"
  | "guidedSetup"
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
  if (language && canSelectModel(language, cfg)) {
    tools.push({
      label: "$(settings-gear) Tune language settings…",
      description: language,
      action: "tuneLanguage",
    });
  }
  const hasOverrides = modelLanguages(cfg).length > 0;
  if (previous) {
    tools.push({
      label: "$(arrow-swap) Switch to Previous Model",
      description: (previous.language ?? "Default") + " → " + previous.from,
      action: "switchToPreviousModel",
    });
  }
  if (hasOverrides) {
    tools.push({ label: "$(discard) Reset language model…", action: "resetModel" });
  }
  if (language && cfg.enabled && rulesFor(language, cfg) && modelFor(cfg, language)) {
    tools.push({
      label: "$(server) Complete with Another Model…",
      action: "completeWithAnotherModel",
    });
  }
  if (language && builtInRules(language)) {
    tools.push(
      {
        label: "$(sparkle) Complete with Instructions",
        action: "completeWithInstructions",
      },
      {
        label: "$(target) Set Session Goal…",
        detail: "Guide this file until it closes. Leave blank to clear.",
        action: "setSessionGoal",
      },
    );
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
      description: cfg.model || (hasOverrides ? "Not set" : "Select a model"),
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
    { label: "$(checklist) Guided Setup…", action: "guidedSetup" },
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

function resetChoice(cfg: Settings, language: string) {
  const fallback = modelFallback(cfg, language);
  return {
    label: fallback.setting === "markdownModel" ? "Use saved Markdown model" : "Use default model",
    description: fallback.model || "No default set",
  };
}

export async function pickModelReset(cfg: Settings) {
  const choices = modelLanguages(cfg)
    .sort()
    .map((language) => {
      const fallback = resetChoice(cfg, language);
      return {
        id: language,
        label: language,
        description: modelFor(cfg, language),
        detail: fallback.label + " · " + fallback.description,
      };
    });
  const choice = await vs.window.showQuickPick(choices, {
    title: "Reset language model",
    placeHolder: "Choose the language whose saved selection you want to remove",
  });
  return choice?.id;
}

export async function pickModel(
  cfg: Settings,
  language: string | undefined,
  available: Set<string>,
  recent: string[],
  issue?: string,
) {
  const selected = modelFor(cfg, language);
  const choices: ModelChoice[] = [];
  if (language) {
    choices.push({ ...resetChoice(cfg, language), id: "" });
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
    placeHolder: issue,
    title: language
      ? "Select a model for " + (language === "markdown" ? "Markdown" : language)
      : "Select a completion model",
  });
  return choice?.id;
}
