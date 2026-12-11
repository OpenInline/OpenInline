import * as vs from "vscode";
import { validateTemplate, type Multiline, type Preset, type Template } from "./fim";
import { quickSettings } from "./quickSettings";
import type { Rules } from "./languages";
import type { Runtime } from "./runtime";
import { endpoint, EndpointError, failureStatus, HttpError, models } from "./transport";
export const section = "openInline";
export const secretName = (base: string) => section + ".token." + base;

// The packaged manifest is the source of truth for numeric bounds and presets.
const properties: Record<
  string,
  { type: string; default: unknown; minimum?: number; maximum?: number; enum?: string[] }
> = require("../package.json").contributes.configuration.properties;

// Messages are shown in diagnostics. Include only setting names and schema constraints.
export class SettingError extends Error {
  constructor(name: string, expectation: string) {
    super(section + "." + name + " — " + expectation);
  }
}

// A newly contributed default can be absent from the host during an update.
// User overrides still take precedence. Never read a workspace override here.
export function read<T>(name: string): T {
  const entry = vs.workspace.getConfiguration(section).inspect<T>(name);
  const spec = properties[section + "." + name]!;
  const value =
    entry?.globalValue !== undefined ? entry.globalValue : (entry?.defaultValue ?? spec.default);
  if (typeof value !== typeof spec.default || (spec.type === "array" && !Array.isArray(value)))
    throw new SettingError(
      name,
      "expected " + (spec.type === "integer" ? "a whole number" : spec.type) + ".",
    );
  if (
    typeof value === "number" &&
    (!Number.isFinite(value) ||
      (spec.minimum !== undefined && value < spec.minimum) ||
      (spec.maximum !== undefined && value > spec.maximum) ||
      (spec.type === "integer" && !Number.isInteger(value)))
  ) {
    const range =
      spec.maximum === undefined
        ? "at least " + spec.minimum
        : "from " + spec.minimum + " to " + spec.maximum;
    throw new SettingError(
      name,
      "enter a " + (spec.type === "integer" ? "whole" : "finite") + " number " + range + ".",
    );
  }
  if (spec.enum && !spec.enum.includes(String(value)))
    throw new SettingError(name, "choose " + spec.enum.join(", ") + ".");
  return value as T;
}
export function destination() {
  const allowRemote = read<boolean>("allowRemoteEndpoint");
  const input = read<string>("endpoint");
  try {
    return { allowRemote, base: endpoint(input, allowRemote) };
  } catch (error) {
    if (error instanceof EndpointError) throw new SettingError("endpoint", error.message);
    throw error;
  }
}
export function settings() {
  const template = read<Template>("template"),
    customTemplate = read<string>("customTemplate"),
    multiline = read<Multiline>("multiline"),
    context = read<Preset>("context");
  const apiMode = read<"fim" | "responses">("apiMode");
  if (apiMode === "fim" && template === "custom") {
    try {
      validateTemplate(customTemplate);
    } catch {
      throw new SettingError(
        "customTemplate",
        "use {{prefix}} and {{suffix}} once each and optionally {{context}} once, within 4096 characters.",
      );
    }
  }
  const exclude = read<string[]>("exclude");
  if (!Array.isArray(exclude) || !exclude.every((x) => typeof x === "string"))
    throw new SettingError("exclude", "use an array of glob strings.");
  const genericLanguages = read<string[]>("genericLanguages");
  if (
    !Array.isArray(genericLanguages) ||
    !genericLanguages.every((id) => typeof id === "string" && /^[a-zA-Z0-9_+.-]+$/.test(id))
  )
    throw new SettingError(
      "genericLanguages",
      "use an array of literal language IDs, such as rust.",
    );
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
  runtime: Pick<Runtime, "configurationSignal" | "connection">,
  guide: () => unknown,
  cancelPending: () => void = () => {},
  diagnostics: () => Promise<string>,
) {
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
    if (key) await ctx.secrets.store(secretName(base), key);
    else await ctx.secrets.delete(secretName(base));
  });
  async function available() {
    const server = destination();
    const signal = runtime.configurationSignal;
    const current = () => !signal.aborted && server.base === destination().base;
    const key = await ctx.secrets.get(secretName(server.base));
    if (!current()) return;
    let ids: string[];
    try {
      ids = await models({ ...server, key }, AbortSignal.any([signal, AbortSignal.timeout(5000)]));
    } catch (error) {
      if (!current()) return;
      runtime.connection(failureStatus(error));
      throw error;
    }
    if (!current()) return;
    runtime.connection(true);
    return { ids, current };
  }
  async function selectModel(key: "model" | "markdownModel") {
    const result = await available();
    if (!result) return;
    const { ids, current: stillCurrent } = result;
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
    if (choice && stillCurrent()) await update(key, choice.id);
  }
  command("selectModel", () => selectModel("model"));
  command("check", async () => {
    const result = await available();
    if (!result) return;
    const { ids } = result;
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
