import * as vs from "vscode";
import type { Preset, Template } from "./fim";
import { endpoint, HttpError, models } from "./transport";

export const section = "goLocalFim";
export function settings() {
  const cfg = vs.workspace.getConfiguration(section);
  function read<T>(name: string): T {
    const entry = cfg.inspect<T>(name)!;
    return entry.globalValue ?? entry.defaultValue!;
  }
  return {
    enabled: read<boolean>("enabled"),
    base: endpoint(read<string>("endpoint")),
    model: read<string>("model").trim(),
    template: read<Template>("template"),
    context: read<Preset>("context"),
    definitions: read<boolean>("definitions"),
    lookupMs: Math.max(1, Math.min(200, read<number>("lookupMs"))),
    timeoutMs: Math.max(100, Math.min(10000, read<number>("timeoutMs"))),
    exclude: read<string[]>("exclude"),
    metrics: read<boolean>("metrics"),
  };
}

export const secretName = (base: string) => section + ".token." + base;

export function registerCommands(ctx: vs.ExtensionContext, stats: () => string) {
  const command = (name: string, action: () => PromiseLike<unknown>) =>
    ctx.subscriptions.push(
      vs.commands.registerCommand(section + "." + name, async () => {
        try {
          await action();
        } catch (err) {
          const message =
            err instanceof HttpError
              ? err.message
              : "Check the local endpoint, API key and server.";
          void vs.window.showErrorMessage("Go Local FIM — " + message);
        }
      }),
    );
  command("settings", () =>
    vs.commands.executeCommand(
      "workbench.action.openSettings",
      "@ext:nick-rose-gh.go-local-fim",
    ),
  );
  command("stats", () => vs.window.showInformationMessage(stats()));
  command("setKey", async () => {
    const { base } = settings();
    const key = await vs.window.showInputBox({
      password: true,
      title: `API key for ${base}`,
      prompt: "Leave empty to remove the saved key.",
    });
    if (key === undefined) return;
    if (key) await ctx.secrets.store(secretName(base), key);
    else await ctx.secrets.delete(secretName(base));
  });
  async function available() {
    const { base } = settings();
    const key = await ctx.secrets.get(secretName(base));
    return models({ base, key }, AbortSignal.timeout(5000));
  }
  command("selectModel", async () => {
    const ids = await available();
    if (!ids.length) return vs.window.showWarningMessage("No local models reported by the server.");
    const id = await vs.window.showQuickPick(ids, { title: "Select a fill-in-the-middle model" });
    if (id)
      await vs.workspace
        .getConfiguration(section)
        .update("model", id, vs.ConfigurationTarget.Global);
  });
  command("check", async () => {
    const ids = await available();
    const { model } = settings();
    if (!model || !ids.includes(model))
      return vs.window.showWarningMessage(
        "Connected. Use Go Local FIM: Select Model to choose an available model.",
      );
    return vs.window.showInformationMessage(
      "Go Local FIM connected. The configured model is listed.",
    );
  });
}
