import * as vs from "vscode";
import { discoverModels } from "./discovery";
import {
  activeRoutes,
  languageIds,
  languageSupportIssue,
  modelFallback,
  modelRoute,
} from "./languages";
import { migrateDeprecatedSettings } from "./migrations";
import { ModelHistory } from "./modelHistory";
import { pickModel, pickModelReset, quickSettings } from "./quickSettings";
import type { Runtime } from "./runtime";
import {
  destination,
  read,
  section,
  secretName,
  SettingError,
  type Settings,
  settings,
  timeoutBounds,
} from "./settings";
import { failureStatus, HttpError } from "./transport";

interface ModelList {
  ids: string[];
  isCurrent: () => boolean;
  issue?: string;
}

interface CommandActions {
  runtime: Pick<Runtime, "configurationSignal" | "connection">;
  stats: () => void;
  guide: () => unknown;
  cancelPending: () => void;
  diagnostics: () => Promise<string>;
}

function update(
  key: string,
  value: string | boolean | number | Record<string, string> | undefined,
) {
  return vs.workspace.getConfiguration(section).update(key, value, vs.ConfigurationTarget.Global);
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
  if (value !== undefined) await update("timeoutMs", Number(value));
}

const languageSwitches = {
  code: {
    label: "Enable Code",
    message: "Code suggestions are off for Go and any other programming languages you enabled.",
  },
  markdown: {
    label: "Enable Markdown",
    message: "Markdown suggestions are off. Enabling them sends nearby text to your server.",
  },
  additionalLanguages: {
    label: "Enable Additional Languages",
    message:
      "Additional Languages is off. Turning it on enables suggestions for Python, Java, JavaScript, TypeScript and any languages in your generic list.",
  },
};

async function offerLanguageSupport(cfg: Settings, language: string, model: string) {
  const issue = languageSupportIssue(language, cfg);
  if (!issue) return;

  const key = issue.toggle;
  const action = key && languageSwitches[key];
  const choice = await vs.window.showWarningMessage(
    "OpenInline saved the model for " + language + ". " + (action?.message ?? issue.hint),
    ...(action ? [action.label] : []),
    "Open Settings",
    "Dismiss",
  );
  if (choice === "Open Settings") {
    return vs.commands.executeCommand("openInline.settings");
  }
  if (!key || !action || choice !== action.label) return;

  // The notification can outlive the picker or a change of server.
  const current = settings();
  if (
    current.base === cfg.base &&
    current.apiMode === cfg.apiMode &&
    current.languageModels[language] === model &&
    languageSupportIssue(language, current)?.toggle === key
  ) {
    await update(key, true);
  }
}

export function registerCommands(ctx: vs.ExtensionContext, actions: CommandActions) {
  const { runtime, stats, guide, cancelPending, diagnostics } = actions;
  const history = new ModelHistory(ctx.globalState);
  const activeLanguage = () => vs.window.activeTextEditor?.document.languageId;
  const command = (name: string, action: () => unknown) =>
    ctx.subscriptions.push(
      vs.commands.registerCommand(section + "." + name, async () => {
        try {
          return await action();
        } catch (err) {
          void vs.window.showErrorMessage(
            "OpenInline — " +
              (err instanceof HttpError || err instanceof SettingError
                ? err.message
                : "Check User Settings, endpoint permissions, API key and server."),
          );
        }
      }),
    );

  command("settings", () =>
    vs.commands.executeCommand("workbench.action.openSettings", "@ext:" + ctx.extension.id),
  );
  command("stats", stats);
  command("diagnostics", diagnostics);
  command("migrateDeprecatedSettings", migrateDeprecatedSettings);
  command("completeWithInstructions", guide);
  command("toggle", () => update("enabled", !read<boolean>("enabled")));

  command("quickSettings", async () => {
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
        await update(key, value);
        return settings();
      },
      history.previous(cfg, language),
    );

    if (!action) return;
    if (action === "switchToPreviousModel") {
      if (activeLanguage() === language) await switchToPreviousModel();
      return;
    }
    if (action === "model") return selectModel();
    if (action === "markdownModel") return selectModel("markdown");
    if (action === "languageModel" && language) return selectModel(language);
    if (action === "resetModel") {
      const signal = runtime.configurationSignal;
      const current = settings();
      const target = await pickModelReset(current);
      if (target && !signal.aborted) await saveModel(current, target, "");
      return;
    }
    if (action === "timeoutMs") return editTimeout();
    return vs.commands.executeCommand(section + "." + action);
  });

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

  async function availableModels(allowReset = false): Promise<ModelList | undefined> {
    const server = destination();
    const signal = runtime.configurationSignal;
    const isCurrent = () => !signal.aborted && server.base === destination().base;
    const result = await discoverModels(ctx.secrets, server, signal, isCurrent);
    if (!result || !isCurrent()) return;

    if (result.kind !== "success") {
      if (result.kind === "failure") runtime.connection(failureStatus(result.error));
      if (allowReset) {
        const reason =
          result.kind === "storage" ? "SecretStorage unavailable" : failureStatus(result.error);
        return { ids: [], isCurrent, issue: reason + ". You can still reset this selection." };
      }
      if (result.kind === "failure") throw result.error;
      void vs.window.showErrorMessage("OpenInline — VS Code could not read SecretStorage.");
      return;
    }

    runtime.connection(true);
    return { ids: result.ids, isCurrent };
  }

  async function selectModel(language?: string) {
    const cfg = settings();
    const canReset = modelRoute(cfg, language).setting !== "model";
    const result = await availableModels(canReset);
    if (!result?.isCurrent()) return;
    const { ids, isCurrent } = result;
    if (!ids.length && !canReset) {
      void vs.window.showWarningMessage("No models reported by the server.");
      return;
    }

    const available = new Set(ids);
    const choice = await pickModel(
      cfg,
      language,
      available,
      history.recent(cfg, available),
      result.issue,
    );
    if (choice === undefined || !isCurrent()) return;
    await saveModel(cfg, language, choice);
    if (language && choice) await offerLanguageSupport(cfg, language, choice);
  }

  async function saveModel(cfg: Settings, language: string | undefined, id: string) {
    if (!language) {
      await update("model", id);
    } else if (!id && !Object.hasOwn(cfg.languageModels, language)) {
      // Only an explicit reset of a legacy selection clears the old setting.
      if (language !== "markdown" || !cfg.markdownModel) return;
      await update("markdownModel", undefined);
    } else {
      const models = { ...cfg.languageModels };
      if (id) models[language] = id;
      else delete models[language];
      await update("languageModels", models);
    }
    const next = language && !id ? modelFallback(cfg, language).model : id;
    await history.record(cfg, language, next);
  }

  async function switchToPreviousModel() {
    const cfg = settings();
    const language = activeLanguage();
    const previous = history.previous(cfg, language);
    if (!previous) {
      void vs.window.showInformationMessage(
        "No previous model. Choose another model in OpenInline Quick Settings first.",
      );
      return;
    }

    const result = await availableModels();
    if (!result?.isCurrent() || language !== activeLanguage()) return;
    if (!result.ids.includes(previous.from)) {
      void vs.window.showWarningMessage(
        "The previous model is no longer listed. Choose another in OpenInline Quick Settings.",
      );
      return;
    }

    // Restore inheritance when the fallback still points to the previous ID.
    const target = previous.language;
    const reset =
      target && previous.inherited && modelFallback(cfg, target).model === previous.from;
    await saveModel(cfg, target, reset ? "" : previous.from);
    vs.window.setStatusBarMessage(
      "OpenInline · " + (target ?? "Default") + " → " + previous.from,
      3000,
    );
  }

  command("switchToPreviousModel", switchToPreviousModel);
  command("selectModel", () => selectModel());
  command("check", async () => {
    const result = await availableModels();
    if (!result?.isCurrent()) return;

    const { ids } = result;
    const cfg = settings();
    const routes = activeRoutes(cfg);
    if (!routes.size && languageIds(cfg).length) {
      void vs.window.showWarningMessage(
        "Connected. Choose a model for an enabled language or run OpenInline: Select Model to set a default.",
      );
      return;
    }
    for (const [key, model] of routes) {
      if (key !== "model" && !ids.includes(model)) {
        void vs.window.showWarningMessage(
          "Connected. A model is not listed. Check openInline." + key + ".",
        );
        return;
      }
    }

    const fallback = routes.get("model");
    if (fallback !== undefined && !ids.includes(fallback)) {
      void vs.window.showWarningMessage(
        "Connected. Run OpenInline: Select Model to choose a listed default model.",
      );
      return;
    }

    const count = new Set(routes.values()).size;
    const message =
      [
        "No languages are enabled.",
        "The configured model is listed.",
        "Both configured models are listed.",
      ][count] ?? "All configured models are listed.";
    void vs.window.showInformationMessage("OpenInline connected. " + message);
  });
}
