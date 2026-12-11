import * as vs from "vscode";
import type { settings } from "./settings";

type Switch = "enabled" | "code" | "markdown" | "autoTrigger";
type Action =
  import("./instructions").Action | "model" | "markdownModel" | "timeoutMs" | "stats" | "settings";
interface Row extends vs.QuickPickItem {
  toggle?: Switch;
  action?: Action;
}

function rows(cfg: ReturnType<typeof settings>): Row[] {
  const group = (label: string) => ({ label, kind: vs.QuickPickItemKind.Separator });
  const toggle = (key: Switch, label: string, detail?: string): Row => ({
    label: (cfg[key] ? "$(check) " : "$(circle-large-outline) ") + label,
    description: cfg[key] ? "On" : "Off",
    toggle: key,
    detail,
  });
  const language = vs.window.activeTextEditor?.document.languageId;
  const guided: Row[] = [];
  if (language === "go" || language === "markdown") {
    guided.push(
      group("Guided completion"),
      { label: "$(sparkle) Complete with Instructions", action: "completeWithInstructions" },
      { label: "$(book) Set Project Convention", action: "setConvention" },
    );
    if (language === "markdown")
      guided.push({ label: "$(markdown) Set Markdown Example", action: "setMarkdownExample" });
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
      description: cfg.markdownModel || "Use default",
      action: "markdownModel",
    },
    ...guided,
    group("Tools"),
    { label: "$(watch) Request timeout", description: cfg.timeoutMs + " ms", action: "timeoutMs" },
    { label: "$(graph) Performance dashboard", action: "stats" },
    { label: "$(gear) Open settings", action: "settings" },
  ];
}

// Keep the menu open for switches. Close it before opening another picker.
export function quickSettings(
  cfg: ReturnType<typeof settings>,
  update: (key: Switch, value: boolean) => Promise<ReturnType<typeof settings>>,
): Promise<Action | undefined> {
  return new Promise((resolve, reject) => {
    const pick = vs.window.createQuickPick<Row>();
    const refresh = (current: typeof cfg, key?: Switch) => {
      pick.title = current.enabled ? "OpenInline" : "OpenInline · Autocomplete disabled";
      pick.items = rows(current);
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
