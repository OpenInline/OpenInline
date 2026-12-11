import * as vs from "vscode";
import { validateTemplate, type Multiline, type Preset, type Template } from "./fim";
import { quickSettings } from "./quickSettings";
import type { Rules } from "./languages";
import { endpoint, failureStatus, HttpError, models, type RequestResult } from "./transport";
export const section = "openInline";
export const secretName = (base: string) => section + ".token." + base;

// The packaged manifest is the source of truth for numeric bounds and presets.
const properties: Record<
  string,
  { type: string; minimum?: number; maximum?: number; enum?: string[] }
> = require("../package.json").contributes.configuration.properties;

// Never use a workspace override for authorization, credentials or prompts.
export function read<T>(name: string): T {
  const entry = vs.workspace.getConfiguration(section).inspect<T>(name)!;
  const value = entry.globalValue ?? entry.defaultValue!;
  if (typeof value !== typeof entry.defaultValue) throw Error("Invalid setting");
  const spec = properties[section + "." + name]!;
  if (
    typeof value === "number" &&
    (!Number.isFinite(value) ||
      (spec.minimum !== undefined && value < spec.minimum) ||
      (spec.maximum !== undefined && value > spec.maximum) ||
      (spec.type === "integer" && !Number.isInteger(value)))
  )
    throw Error("Invalid numeric setting");
  if (spec.enum && !spec.enum.includes(String(value))) throw Error("Invalid preset");
  return value;
}
export function destination() {
  const allowRemote = read<boolean>("allowRemoteEndpoint");
  return { allowRemote, base: endpoint(read<string>("endpoint"), allowRemote) };
}
export function settings() {
  const template = read<Template>("template"),
    customTemplate = read<string>("customTemplate"),
    multiline = read<Multiline>("multiline"),
    context = read<Preset>("context");
  const apiMode = read<"fim" | "responses">("apiMode");
  if (apiMode === "fim" && template === "custom") validateTemplate(customTemplate);
  const exclude = read<string[]>("exclude");
  if (!Array.isArray(exclude) || !exclude.every((x) => typeof x === "string"))
    throw Error("Invalid exclusions");
  const genericLanguages = read<string[]>("genericLanguages");
  if (
    !Array.isArray(genericLanguages) ||
    !genericLanguages.every((id) => typeof id === "string" && /^[a-zA-Z0-9_+.-]+$/.test(id))
  )
    throw Error("Use literal language IDs");
  return {
    ...destination(),
    apiMode,
    code: read<boolean>("code"),
    markdown: read<boolean>("markdown"),
    markdownModel: read<string>("markdownModel").trim(),
    markdownMaxTokens: read<number>("markdownMaxTokens"),
    additionalLanguages: read<boolean>("additionalLanguages"),
    genericLanguages,
    template,
    customTemplate,
    multiline,
    context,
    exclude,
    model: read<string>("model").trim(),
    enabled: read<boolean>("enabled"),
    definitions: read<boolean>("definitions"),
    inputPricePerMillion: read<number>("inputPricePerMillion"),
    cachedInputPricePerMillion: read<number>("cachedInputPricePerMillion"),
    cacheWrite30mPricePerMillion: read<number>("cacheWrite30mPricePerMillion"),
    cacheWrite12hPricePerMillion: read<number>("cacheWrite12hPricePerMillion"),
    outputPricePerMillion: read<number>("outputPricePerMillion"),
    metrics: read<boolean>("metrics"),
    autoTrigger: read<boolean>("autoTrigger"),
    completionCache: read<boolean>("completionCache"),
    pauseOnBattery: read<boolean>("pauseOnBattery"),
    warmUpModel: read<boolean>("warmUpModel"),
    lookupMs: read<number>("lookupMs"),
    timeoutMs: read<number>("timeoutMs"),
    debounceMs: read<number>("debounceMs"),
    maxTokens: read<number>("maxTokens"),
    temperature: read<number>("temperature"),
    prefixCharacters: read<number>("prefixCharacters"),
    suffixCharacters: read<number>("suffixCharacters"),
  };
}

export function modelFor(cfg: ReturnType<typeof settings>, rules?: Rules) {
  return rules === "markdown" && cfg.markdownModel ? cfg.markdownModel : cfg.model;
}

export function registerCommands(
  ctx: vs.ExtensionContext,
  stats: () => void,
  connection: (result: RequestResult) => void,
  guide: () => unknown,
  cancelGuidance: () => void = () => {},
) {
  const command = (name: string, action: () => unknown) =>
    ctx.subscriptions.push(
      vs.commands.registerCommand(section + "." + name, async () => {
        try {
          await action();
        } catch (err) {
          void vs.window.showErrorMessage(
            "OpenInline — " +
              (err instanceof HttpError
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
  command("completeWithInstructions", guide);
  const update = (key: string, value: string | boolean | number) =>
    vs.workspace.getConfiguration(section).update(key, value, vs.ConfigurationTarget.Global);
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
    if (action === "timeoutMs") {
      const { minimum, maximum } = properties["openInline.timeoutMs"]!;
      const value = await vs.window.showInputBox({
        title: "Request timeout in milliseconds",
        value: String(read<number>("timeoutMs")),
        prompt: "Maximum generation time for code and Markdown",
        validateInput: (text) =>
          /^\d+$/.test(text) && Number(text) >= minimum! && Number(text) <= maximum!
            ? undefined
            : `Enter a whole number from ${minimum} to ${maximum}.`,
      });
      if (value !== undefined) await update(action, Number(value));
      return;
    }
    return vs.commands.executeCommand(section + "." + action);
  });
  command("trigger", async () => {
    cancelGuidance();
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
    if (key) await ctx.secrets.store(secretName(base), key);
    else await ctx.secrets.delete(secretName(base));
  });
  async function available() {
    const server = destination();
    const key = await ctx.secrets.get(secretName(server.base));
    let ids: string[];
    try {
      ids = await models({ ...server, key }, AbortSignal.timeout(5000));
    } catch (error) {
      if (server.base === destination().base) connection(failureStatus(error));
      throw error;
    }
    if (server.base !== destination().base) throw Error("Endpoint changed");
    connection(true);
    return { ids, base: server.base };
  }
  async function selectModel(key: "model" | "markdownModel") {
    const { ids, base } = await available();
    const markdown = key === "markdownModel";
    if (!ids.length && !markdown) {
      void vs.window.showWarningMessage("No models reported by the server.");
      return;
    }
    const current = read<string>(key).trim();
    const choices = ids.map((id) => ({
      label: id,
      id,
      description: id === current ? "Current" : "",
    }));
    if (markdown)
      choices.unshift({
        label: "Use default model",
        id: "",
        description: read<string>("model").trim(),
      });
    const choice = await vs.window.showQuickPick(choices, {
      title: markdown ? "Select a Markdown model" : "Select a completion model",
    });
    if (choice && base === destination().base) await update(key, choice.id);
  }
  command("selectModel", () => selectModel("model"));
  command("check", async () => {
    const { ids } = await available();
    const model = read<string>("model").trim();
    const override = read<boolean>("markdown") && read<string>("markdownModel").trim();
    if (override && !ids.includes(override))
      void vs.window.showWarningMessage(
        "Connected. The Markdown model is not listed. Check openInline.markdownModel.",
      );
    else if (override && !read<boolean>("code"))
      void vs.window.showInformationMessage("OpenInline connected. The Markdown model is listed.");
    else if (override && !model)
      void vs.window.showInformationMessage(
        "OpenInline connected. The Markdown model is listed. Select a model for code to enable code suggestions.",
      );
    else if (!model || !ids.includes(model))
      void vs.window.showWarningMessage(
        "Connected. Run OpenInline: Select Model to choose a listed model.",
      );
    else
      void vs.window.showInformationMessage(
        override && override !== model
          ? "OpenInline connected. Both configured models are listed."
          : "OpenInline connected. The configured model is listed.",
      );
  });
}
