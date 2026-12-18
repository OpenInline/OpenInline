import type { ApiMode } from "./hosted";
import * as vs from "vscode";
import { discoverModels } from "./discovery";
import {
  activeRoutes,
  languageSupportIssue,
  languagesWithoutModel,
  modelFallback,
  modelRoute,
} from "./languages";
import { ModelHistory } from "./modelHistory";
import { pickModel, pickModelReset } from "./quickSettings";
import type { Runtime } from "./runtime";
import { destination, read, settings, type Settings, updateUserSetting } from "./settings";
import { failureStatus } from "./transport";

export type ModelRuntime = Pick<Runtime, "configurationSignal" | "connection">;

interface ModelList {
  ids: string[];
  isCurrent: () => boolean;
  issue?: string;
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
      "Additional Languages is off. Turning it on enables suggestions for Python, Java, Rust, JavaScript, TypeScript, JSX, TSX and any languages in your generic list.",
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
    await updateUserSetting(key, true);
  }
}

export function activeLanguage() {
  return vs.window.activeTextEditor?.document.languageId;
}

export function createModelCommands(
  ctx: Pick<vs.ExtensionContext, "secrets" | "globalState">,
  runtime: ModelRuntime,
) {
  const history = new ModelHistory(ctx.globalState);

  async function availableModels(allowReset = false): Promise<ModelList | undefined> {
    const server = { ...destination(), apiMode: read<ApiMode>("apiMode") };
    const signal = runtime.configurationSignal;
    const isCurrent = () => !signal.aborted && server.base === destination().base;
    const result = await discoverModels(ctx.secrets, server, signal, isCurrent);
    if (!result || !isCurrent()) return;

    if (result.kind !== "success") {
      const reason =
        result.kind === "storage" ? "Credential unavailable" : failureStatus(result.error);
      runtime.connection(reason);
      if (allowReset) {
        return { ids: [], isCurrent, issue: reason + ". You can still reset this selection." };
      }
      if (result.kind === "failure") throw result.error;
      void vs.window.showErrorMessage("OpenInline — VS Code could not read SecretStorage.");
      return;
    }

    runtime.connection(true);
    return { ids: result.ids, isCurrent };
  }

  async function chooseOnce(current: string) {
    const result = await availableModels();
    if (!result?.isCurrent()) return;
    const choices = result.ids.filter((id) => id !== current);
    if (!choices.length) {
      void vs.window.showInformationMessage(
        "OpenInline — No other models are available on this server.",
      );
      return;
    }

    const model = await vs.window.showQuickPick(choices, {
      title: "OpenInline: Complete with Another Model",
      placeHolder:
        "Use a different model for one suggestion on " + new URL(destination().base).host,
    });
    if (result.isCurrent() && model && choices.includes(model)) return model;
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

  // Reset uses the saved selections even if discovery is unavailable.
  async function resetModel() {
    const signal = runtime.configurationSignal;
    const current = settings();
    const target = await pickModelReset(current);
    if (target && !signal.aborted) await saveModel(current, target, "");
  }

  async function saveModel(cfg: Settings, language: string | undefined, id: string) {
    if (!language) {
      await updateUserSetting("model", id);
    } else if (!id && !Object.hasOwn(cfg.languageModels, language)) {
      // Only an explicit reset of a legacy selection clears the old setting.
      if (language !== "markdown" || !cfg.markdownModel) return;
      await updateUserSetting("markdownModel", undefined);
    } else {
      const models = { ...cfg.languageModels };
      if (id) models[language] = id;
      else delete models[language];
      await updateUserSetting("languageModels", models);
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

  async function checkConnection() {
    const result = await availableModels();
    if (!result?.isCurrent()) return;

    const { ids } = result;
    const cfg = settings();
    const routes = activeRoutes(cfg);
    const missing = languagesWithoutModel(cfg);
    if (!routes.size && missing.length) {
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
    // A blank default can be intentional when only specific languages have models.
    const coverage = missing.length ? " No model selected for " + missing.join(", ") + "." : "";
    void vs.window.showInformationMessage("OpenInline connected. " + message + coverage);
  }

  return {
    chooseOnce,
    selectModel,
    resetModel,
    switchToPreviousModel,
    checkConnection,
    previousModel(cfg: Settings, language?: string) {
      return history.previous(cfg, language);
    },
  };
}
