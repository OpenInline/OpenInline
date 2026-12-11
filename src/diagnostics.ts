import * as vs from "vscode";
import { excluded } from "./context";
import { bufferFits } from "./document";
import { rulesFor } from "./languages";
import type { Runtime } from "./runtime";
import { permitted } from "./scope";
import { secretName, type settings } from "./settings";
import { failureStatus, models } from "./transport";

function advice(status: string) {
  switch (status) {
    case "Disabled":
      return "Turn on Autocomplete in OpenInline: Quick Settings.";
    case "HTTP 401":
    case "HTTP 403":
      return "Check access and run OpenInline: Set or Clear API Key for this endpoint.";
    case "Timed out":
      return "Check server load and the request timeout.";
    case "Invalid response":
      return "Check the server's API response format.";
    case "Disconnected":
      return "Check that the endpoint is reachable from this extension host.";
    default:
      return status.startsWith("HTTP ") ? "Check the API base path and server logs." : "";
  }
}

async function editorCheck(cfg: ReturnType<typeof settings>) {
  const doc = vs.window.activeTextEditor?.document;
  if (!doc) return "Open a saved file to check editor eligibility.";
  if (!rulesFor(doc.languageId, cfg))
    return "Suggestions are off for this language. Check Quick Settings and language support.";
  if (!vs.workspace.getConfiguration("editor", doc).get<boolean>("inlineSuggest.enabled"))
    return "Enable editor.inlineSuggest.enabled for this language.";
  const folder = vs.workspace.getWorkspaceFolder(doc.uri);
  if (!folder || doc.uri.scheme !== "file") return "Open a saved file inside a workspace folder.";
  if (excluded(doc, folder, cfg.exclude))
    return "The active file matches an exclusion. Check openInline.exclude, files.exclude and search.exclude.";
  if (!(await permitted(folder.uri.fsPath, doc.uri.fsPath, doc.languageId)))
    return "The active file failed the on-disk path, file type or 512 KiB size check.";
  if (!bufferFits(doc)) return "The active editor buffer exceeds 512 KiB, including unsaved edits.";
  return "The active file passes the language, path and size checks.";
}

export async function diagnosticReport(ctx: vs.ExtensionContext, runtime: Runtime) {
  const changed = "Settings changed during the check. Run diagnostics again.";
  const cfg = runtime.config;
  const signal = runtime.configurationSignal;
  const status = runtime.state;
  const hint = advice(status);
  const lines = [
    "OpenInline " + ctx.extension.packageJSON.version + " · VS Code " + vs.version,
    "Status: " + status + (hint ? ". " + hint : ""),
  ];
  if (!cfg)
    return [
      ...lines,
      runtime.settingsIssue,
      "Correct the setting in User Settings and run diagnostics again.",
    ].join("\n");
  lines.push("Settings validated. API mode: " + cfg.apiMode + ".");
  if (!vs.workspace.isTrusted)
    return [...lines, "Restricted Mode. OpenInline requires a trusted workspace."].join("\n");
  lines.push(await editorCheck(cfg));
  if (cfg.enabled && !cfg.autoTrigger)
    lines.push("Automatic suggestions are off. Use OpenInline: Trigger Completion.");
  if (signal.aborted || runtime.config !== cfg) return changed;
  let key;
  try {
    key = await ctx.secrets.get(secretName(cfg.base));
  } catch {
    return [
      ...lines,
      "VS Code could not read SecretStorage. Check OS credential storage for this profile.",
    ].join("\n");
  }
  lines.push(
    key
      ? "An API key is stored for this endpoint."
      : "No API key is stored for this endpoint. Local servers may allow anonymous access.",
  );
  if (signal.aborted || runtime.config !== cfg) return changed;
  try {
    const ids = await models(
      { base: cfg.base, allowRemote: cfg.allowRemote, key },
      AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    );
    lines.push("GET /models succeeded. Listed models: " + ids.length + ".");
    const check = (setting: string, id: string) => {
      if (!id) lines.push(setting + " is empty. Select a model in Quick Settings.");
      else
        lines.push(
          setting +
            (ids.includes(id)
              ? " is listed."
              : " is absent from the list. Verify the configured ID with the server."),
        );
    };
    if (cfg.code || (cfg.markdown && !cfg.markdownModel)) check("openInline.model", cfg.model);
    if (cfg.markdown && cfg.markdownModel) check("openInline.markdownModel", cfg.markdownModel);
    lines.push("To test generation, run OpenInline: Trigger Completion in a supported file.");
  } catch (error) {
    const result = failureStatus(error);
    const hint =
      result === "Timed out"
        ? "Model discovery exceeded five seconds. Check the server from this extension host."
        : advice(result);
    lines.push("GET /models failed: " + result + ". " + hint);
  }
  if (signal.aborted || cfg !== runtime.config) return changed;
  return lines.join("\n");
}
