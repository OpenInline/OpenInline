import * as vs from "vscode";
import { discoverModels } from "./discovery";
import { quickSettings } from "./quickSettings";
import type { Runtime } from "./runtime";
import {
  destination,
  read,
  section,
  secretName,
  SettingError,
  settings,
  timeoutBounds,
} from "./settings";
import { failureStatus, HttpError } from "./transport";

interface CommandActions {
  runtime: Pick<Runtime, "configurationSignal" | "connection">;
  stats: () => void;
  guide: () => unknown;
  cancelPending: () => void;
  diagnostics: () => Promise<string>;
}

function update(key: string, value: string | boolean | number) {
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

export function registerCommands(ctx: vs.ExtensionContext, actions: CommandActions) {
  const { runtime, stats, guide, cancelPending, diagnostics } = actions;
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
  command("completeWithInstructions", guide);
  command("toggle", () => update("enabled", !read<boolean>("enabled")));

  command("quickSettings", async () => {
    let cfg;
    try {
      cfg = settings();
    } catch {
      return vs.commands.executeCommand("openInline.settings");
    }

    const action = await quickSettings(cfg, async (key, value) => {
      await update(key, value);
      return settings();
    });

    if (!action) return;
    if (action === "model" || action === "markdownModel") return selectModel(action);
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

  async function availableModels() {
    const server = destination();
    const signal = runtime.configurationSignal;
    const isCurrent = () => !signal.aborted && server.base === destination().base;
    const result = await discoverModels(ctx.secrets, server, signal, isCurrent);
    if (!result || !isCurrent()) return;

    if (result.kind === "storage") {
      void vs.window.showErrorMessage("OpenInline — VS Code could not read SecretStorage.");
      return;
    }
    if (result.kind === "failure") {
      runtime.connection(failureStatus(result.error));
      throw result.error;
    }

    runtime.connection(true);
    return { ids: result.ids, isCurrent };
  }

  async function selectModel(key: "model" | "markdownModel") {
    const result = await availableModels();
    if (!result?.isCurrent()) return;
    const { ids, isCurrent } = result;
    const markdown = key === "markdownModel";
    if (!ids.length && !markdown) {
      void vs.window.showWarningMessage("No models reported by the server.");
      return;
    }

    const selectedId = read<string>(key).trim();
    const choices = ids.map((id) => ({
      label: id,
      id,
      description: id === selectedId ? "Current" : "",
    }));
    if (markdown) {
      choices.unshift({
        label: "Use default model",
        id: "",
        description: read<string>("model").trim(),
      });
    }

    const choice = await vs.window.showQuickPick(choices, {
      title: markdown ? "Select a Markdown model" : "Select a completion model",
    });
    if (choice && isCurrent()) await update(key, choice.id);
  }

  command("selectModel", () => selectModel("model"));
  command("check", async () => {
    const result = await availableModels();
    if (!result?.isCurrent()) return;

    const { ids } = result;
    const model = read<string>("model").trim();
    const override = read<boolean>("markdown") && read<string>("markdownModel").trim();

    if (override && !ids.includes(override)) {
      void vs.window.showWarningMessage(
        "Connected. The Markdown model is not listed. Check openInline.markdownModel.",
      );
    } else if (override && !read<boolean>("code")) {
      void vs.window.showInformationMessage("OpenInline connected. The Markdown model is listed.");
    } else if (override && !model) {
      void vs.window.showInformationMessage(
        "OpenInline connected. The Markdown model is listed. Select a model for code to enable code suggestions.",
      );
    } else if (!model || !ids.includes(model)) {
      void vs.window.showWarningMessage(
        "Connected. Run OpenInline: Select Model to choose a listed model.",
      );
    } else {
      void vs.window.showInformationMessage(
        override && override !== model
          ? "OpenInline connected. Both configured models are listed."
          : "OpenInline connected. The configured model is listed.",
      );
    }
  });
}
