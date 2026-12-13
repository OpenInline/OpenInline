import * as vs from "vscode";
import { migrateDeprecatedSettings } from "./migrations";
import { activeLanguage, createModelCommands, type ModelRuntime } from "./modelCommands";
import { quickSettings } from "./quickSettings";
import {
  destination,
  read,
  section,
  secretName,
  SettingError,
  settings,
  timeoutBounds,
  updateUserSetting,
} from "./settings";
import { HttpError } from "./transport";

interface CommandActions {
  runtime: ModelRuntime;
  stats: () => void;
  completeOnce: (chooseModel?: (current: string) => Promise<string | undefined>) => unknown;
  cancelPending: () => void;
  diagnostics: () => Promise<string>;
}

async function editTimeout() {
  const { minimum, maximum } = timeoutBounds();
  const value = await vs.window.showInputBox({
    title: "Request timeout in milliseconds",
    value: String(read<number>("timeoutMs")),
    prompt: "Maximum generation time for code and Markdown",
    validateInput: (text) =>
      /^\d+$/.test(text) && Number(text) >= minimum && Number(text) <= maximum
        ? undefined
        : `Enter a whole number from ${minimum} to ${maximum}.`,
  });
  if (value !== undefined) await updateUserSetting("timeoutMs", Number(value));
}

async function openQuickSettings(models: ReturnType<typeof createModelCommands>) {
  let cfg;
  try {
    cfg = settings();
  } catch {
    return vs.commands.executeCommand("openInline.settings");
  }

  const language = activeLanguage();
  const action = await quickSettings(
    cfg,
    language,
    async (key, value) => {
      await updateUserSetting(key, value);
      return settings();
    },
    models.previousModel(cfg, language),
  );

  switch (action) {
    case undefined:
      return;
    case "model":
      return models.selectModel();
    case "markdownModel":
      return models.selectModel("markdown");
    case "languageModel":
      if (language) await models.selectModel(language);
      return;
    case "resetModel":
      return models.resetModel();
    case "switchToPreviousModel":
      if (activeLanguage() === language) await models.switchToPreviousModel();
      return;
    case "timeoutMs":
      return editTimeout();
    default:
      return vs.commands.executeCommand(section + "." + action);
  }
}

export function registerCommands(ctx: vs.ExtensionContext, actions: CommandActions) {
  const { runtime, stats, completeOnce, cancelPending, diagnostics } = actions;
  const models = createModelCommands(ctx, runtime);

  function command(name: string, action: () => unknown) {
    const registration = vs.commands.registerCommand(section + "." + name, async () => {
      try {
        return await action();
      } catch (err) {
        const message =
          err instanceof HttpError || err instanceof SettingError
            ? err.message
            : "Check User Settings, endpoint permissions, API key and server.";
        void vs.window.showErrorMessage("OpenInline — " + message);
      }
    });
    ctx.subscriptions.push(registration);
  }

  command("settings", () =>
    vs.commands.executeCommand("workbench.action.openSettings", "@ext:" + ctx.extension.id),
  );
  command("stats", stats);
  command("diagnostics", diagnostics);
  command("migrateDeprecatedSettings", migrateDeprecatedSettings);
  command("completeWithInstructions", () => completeOnce());
  command("completeWithAnotherModel", () => completeOnce(models.chooseOnce));
  command("toggle", () => updateUserSetting("enabled", !read<boolean>("enabled")));
  command("quickSettings", () => openQuickSettings(models));
  command("switchToPreviousModel", models.switchToPreviousModel);
  command("selectModel", () => models.selectModel());
  command("check", models.checkConnection);

  command("trigger", async () => {
    cancelPending();
    if (!read<boolean>("enabled")) {
      void vs.window.showInformationMessage(
        "Run OpenInline: Toggle Autocomplete to enable suggestions.",
      );
      return;
    }
    await vs.commands.executeCommand("editor.action.inlineSuggest.trigger");
  });

  command("setKey", async () => {
    const { base } = destination();
    const key = await vs.window.showInputBox({
      password: true,
      title: "API key for " + base,
      prompt: "Leave empty to remove the saved key.",
    });
    if (key === undefined) return;
    if (key) {
      await ctx.secrets.store(secretName(base), key);
    } else {
      await ctx.secrets.delete(secretName(base));
    }
  });
}
