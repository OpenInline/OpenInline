import * as vs from "vscode";
import { isDeepStrictEqual } from "node:util";
import { isLanguageMap, section } from "./settings";
import { validModelId } from "./transport";

const reminderKey = "migration.markdownModel.v1";
const day = 24 * 60 * 60 * 1000;
const conflict =
  "The Markdown IDs in openInline.markdownModel and openInline.languageModels differ. Review both in User Settings and keep the one you want in the markdown entry.";
const invalid =
  "Check openInline.markdownModel and openInline.languageModels in User Settings before migrating.";

// Read only explicit user values. A workspace override or a default must never
// become a user setting when we copy the map.
function inspectMigration() {
  const config = vs.workspace.getConfiguration(section);
  const old = config.inspect<unknown>("markdownModel")?.globalValue;
  if (old === undefined) return;

  const entry = config.inspect<unknown>("languageModels");
  const models = entry?.globalValue === undefined ? {} : entry.globalValue;
  if (!entry || !validModelId(old, true) || !isLanguageMap(models)) {
    return { issue: invalid };
  }

  const id = old.trim();
  if (id && models.markdown && models.markdown.trim() !== id) {
    return { issue: conflict };
  }
  return { old, models, copy: id && !models.markdown ? id : undefined };
}

export function migrationHint() {
  const plan = inspectMigration();
  if (!plan) return;
  const action =
    plan.issue ??
    "Run OpenInline: Migrate Deprecated Settings to " +
      (plan.copy
        ? "move it to the markdown entry in openInline.languageModels."
        : "remove the redundant setting.");
  return "Deprecated setting: openInline.markdownModel. " + action;
}

let migrating = false;

export async function migrateDeprecatedSettings() {
  if (migrating) return;
  const plan = inspectMigration();
  if (!plan) {
    void vs.window.showInformationMessage("OpenInline has no deprecated User Settings to migrate.");
    return;
  }
  if (plan.issue !== undefined) {
    void vs.window.showWarningMessage(plan.issue);
    return;
  }

  migrating = true;
  try {
    const target = vs.ConfigurationTarget.Global;
    if (plan.copy) {
      const updated = { ...plan.models, markdown: plan.copy };
      await vs.workspace.getConfiguration(section).update("languageModels", { ...updated }, target);
      // A configuration snapshot can go stale across an await. Keep the
      // fallback unless the new map and original source are both intact.
      const current = inspectMigration();
      if (
        !current ||
        current.old !== plan.old ||
        !isDeepStrictEqual({ ...current.models }, updated)
      ) {
        throw new Error("Settings changed during migration");
      }
    }
    await vs.workspace.getConfiguration(section).update("markdownModel", undefined, target);
    if (inspectMigration()) throw new Error("Legacy setting still present");
    vs.window.setStatusBarMessage("OpenInline · Markdown settings migrated", 3000);
  } catch {
    void vs.window.showErrorMessage(
      "OpenInline couldn’t finish migrating Markdown settings. Check User Settings and run OpenInline: Migrate Deprecated Settings again.",
    );
  } finally {
    migrating = false;
  }
}

export async function offerMigration(state: vs.Memento) {
  const plan = inspectMigration();
  if (!plan || plan.issue) return;
  const reminder = state.get<number | "dismissed">(reminderKey);
  const now = Date.now();
  if (reminder === "dismissed" || (reminder && now < reminder)) return;

  try {
    // Record the cooldown before showing the notification so even closing
    // the window without answering won't cause a prompt at every launch.
    await state.update(reminderKey, now + (reminder ? 30 : 7) * day);
    const action = await vs.window.showInformationMessage(
      "You’re using the legacy openInline.markdownModel setting. Select Migrate Settings to " +
        (plan.copy
          ? "move it to openInline.languageModels automatically. Your current setup still works."
          : "remove the redundant setting without changing your model."),
      "Migrate Settings",
      "Remind Me Later",
      "Don't Show Again",
    );
    if (action === "Don't Show Again") {
      await state.update(reminderKey, "dismissed");
    } else if (action === "Migrate Settings") {
      if (inspectMigration()?.old !== plan.old) {
        void vs.window.showInformationMessage(
          "Markdown settings changed. Run OpenInline: Migrate Deprecated Settings to review the current settings.",
        );
        return;
      }
      await migrateDeprecatedSettings();
    }
  } catch {
    // Notification storage is optional. The command and diagnostics still work.
  }
}
