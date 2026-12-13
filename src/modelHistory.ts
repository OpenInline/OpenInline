import { createHash } from "node:crypto";
import type { Memento } from "vscode";
import { canSelectModel, modelRoute } from "./languages";
import type { Settings } from "./settings";

interface Selection {
  server: string;
  language?: string;
  from: string;
  to: string;
  inherited: boolean;
}

const storageKey = "modelSelections.v1";
const historyLimit = 32;
const recentLimit = 5;

// Keep endpoint URLs and credentials out of profile history.
function serverKey(cfg: Settings) {
  return createHash("sha256")
    .update(JSON.stringify([cfg.base, cfg.apiMode]))
    .digest("hex");
}

export class ModelHistory {
  constructor(private readonly state: Memento) {}

  private entries() {
    return this.state.get<Selection[]>(storageKey, []);
  }

  async record(cfg: Settings, language: string | undefined, to: string) {
    const route = modelRoute(cfg, language);
    if (route.model === to) return;

    const selection: Selection = {
      server: serverKey(cfg),
      language,
      from: route.model,
      to,
      inherited: route.setting === "model" || route.setting === "markdownModel",
    };
    await this.state.update(storageKey, [selection, ...this.entries()].slice(0, historyLimit));
  }

  recent(cfg: Settings, available: Set<string>) {
    const server = serverKey(cfg);
    const recent = new Set<string>();
    for (const item of this.entries()) {
      if (item.server !== server) continue;
      for (const id of [item.to, item.from]) {
        if (available.has(id)) recent.add(id);
        if (recent.size === recentLimit) return [...recent];
      }
    }
    return [...recent];
  }

  previous(cfg: Settings, language?: string) {
    const server = serverKey(cfg);
    const active = language && canSelectModel(language, cfg) ? language : undefined;
    const route = modelRoute(cfg, active);

    // A language that inherits the default can either have just cleared an
    // override or have followed a default change. Undo the more recent one.
    const last = this.entries().find(
      (item) =>
        item.server === server &&
        (item.language === active || (!item.language && route.setting === "model")),
    );
    if (last?.from && last.to === route.model) return last;
  }
}
