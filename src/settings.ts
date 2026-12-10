import * as vs from "vscode";
import { validateTemplate, type Multiline, type Preset, type Template } from "./fim";
import { endpoint, HttpError, models } from "./transport";
export const section = "openInline";
export const secretName = (base: string) => section + ".token." + base;

// Never use a workspace override for authorization, credentials or prompts.
export function read<T>(name: string): T {
  const entry = vs.workspace.getConfiguration(section).inspect<T>(name)!;
  const value = entry.globalValue ?? entry.defaultValue!;
  if (typeof value !== typeof entry.defaultValue) throw Error("Invalid setting");
  return value;
}
function number(name: string, min: number, max: number) {
  const n = read<number>(name);
  if (!Number.isFinite(n) || n < min || n > max || (name !== "temperature" && !Number.isInteger(n)))
    throw Error("Invalid numeric setting");
  return n;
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
  if (
    !["qwen", "starcoder", "custom"].includes(template) ||
    !["auto", "singleLine", "multiline"].includes(multiline) ||
    !["compact", "responsive", "balanced", "extended"].includes(context)
  )
    throw Error("Invalid preset");
  if (template === "custom") validateTemplate(customTemplate);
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
    metrics: read<boolean>("metrics"),
    autoTrigger: read<boolean>("autoTrigger"),
    completionCache: read<boolean>("completionCache"),
    pauseOnBattery: read<boolean>("pauseOnBattery"),
    warmUpModel: read<boolean>("warmUpModel"),
    lookupMs: number("lookupMs", 1, 200),
    timeoutMs: number("timeoutMs", 100, 10000),
    debounceMs: number("debounceMs", 0, 2000),
    maxTokens: number("maxTokens", 1, 1024),
    temperature: number("temperature", 0, 2),
    prefixCharacters: number("prefixCharacters", 0, 32768),
    suffixCharacters: number("suffixCharacters", 0, 16384),
  };
}

export function registerCommands(
  ctx: vs.ExtensionContext,
  stats: () => void,
  connection: (ok: boolean) => void,
) {
  const command = (name: string, action: () => unknown) =>
    ctx.subscriptions.push(
      vs.commands.registerCommand(section + "." + name, async () => {
        try {
          await action();
        } catch (err) {
          if (["check", "selectModel"].includes(name)) connection(false);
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
  command("toggle", () =>
    vs.workspace
      .getConfiguration(section)
      .update("enabled", !read<boolean>("enabled"), vs.ConfigurationTarget.Global),
  );
  command("trigger", async () => {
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
    const ids = await models({ ...server, key }, AbortSignal.timeout(5000));
    if (server.base !== destination().base) throw Error("Endpoint changed");
    connection(true);
    return { ids, base: server.base };
  }
  command("selectModel", async () => {
    const { ids, base } = await available();
    if (!ids.length) {
      void vs.window.showWarningMessage("No models reported by the server.");
      return;
    }
    const id = await vs.window.showQuickPick(ids, { title: "Select a fill-in-the-middle model" });
    if (id && base === destination().base)
      await vs.workspace
        .getConfiguration(section)
        .update("model", id, vs.ConfigurationTarget.Global);
  });
  command("check", async () => {
    const { ids } = await available();
    const model = read<string>("model").trim();
    if (!model || !ids.includes(model))
      void vs.window.showWarningMessage(
        "Connected. Run OpenInline: Select Model to choose a listed model.",
      );
    else
      void vs.window.showInformationMessage(
        "OpenInline connected. The configured model is listed.",
      );
  });
}
