import { openAIBase, tierFor } from "./hosted";
import * as vs from "vscode";
import { excluded } from "./context";
import { bufferFits } from "./document";
import {
  activeRoutes,
  canSelectModel,
  languageSupportIssue,
  languagesWithoutModel,
  modelLanguages,
  modelRoute,
  redundantGenericLanguages,
} from "./languages";
import { migrationHint } from "./migrations";
import type { Runtime } from "./runtime";
import { permitted } from "./scope";
import { discoverModels } from "./discovery";
import type { Settings } from "./settings";
import { failureStatus } from "./transport";

function advice(status: string) {
  switch (status) {
    case "Disabled":
      return "Turn on Autocomplete in OpenInline: Quick Settings.";
    case "No model assigned":
      return "Only languages with a model selection receive suggestions.";
    case "Credential unavailable":
      return "VS Code could not read SecretStorage. Check OS credential storage for this profile.";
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

async function editorCheck(cfg: Settings) {
  const doc = vs.window.activeTextEditor?.document;
  if (!doc) return "Open a saved file to check editor eligibility.";
  if (!canSelectModel(doc.languageId, cfg)) {
    return "Suggestions are off for this language. Check Quick Settings and language support.";
  }
  const issue = languageSupportIssue(doc.languageId, cfg);
  if (issue) {
    if (modelRoute(cfg, doc.languageId).setting !== "model") {
      return "Suggestions are off for the active language (" + doc.languageId + ").";
    }
    return "Suggestions are off for this language. " + issue.hint;
  }
  if (!vs.workspace.getConfiguration("editor", doc).get<boolean>("inlineSuggest.enabled")) {
    return "Enable editor.inlineSuggest.enabled for this language.";
  }

  const folder = vs.workspace.getWorkspaceFolder(doc.uri);
  if (!folder || doc.uri.scheme !== "file") return "Open a saved file inside a workspace folder.";
  if (excluded(doc, folder, cfg.exclude)) {
    return "The active file matches an exclusion. Check openInline.exclude, files.exclude and search.exclude.";
  }
  if (!(await permitted(folder.uri.fsPath, doc.uri.fsPath, doc.languageId))) {
    return "The active file failed the on-disk path, file type or 512 KiB size check.";
  }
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
  const migration = migrationHint();
  if (migration) lines.push(migration);
  if (!cfg) {
    return [
      ...lines,
      runtime.settingsIssue,
      "Correct the setting in User Settings and run diagnostics again.",
    ].join("\n");
  }

  lines.push("Settings validated. API mode: " + cfg.apiMode + ".");
  if (cfg.responsesWebSocket) {
    if (cfg.apiMode !== "responses" || cfg.base !== openAIBase) {
      lines.push(
        "openInline.responsesWebSocket is inactive. It requires Responses mode at the OpenAI API base.",
      );
    } else {
      lines.push(
        "WebSocket requested. Last generation transport: " +
          (runtime.socket?.lastTransport ?? "none") +
          ".",
      );
    }
  }
  if (cfg.serviceTier && cfg.serviceTier !== "standard") {
    for (const [setting, model] of activeRoutes(cfg)) {
      if (tierFor(model, cfg.apiMode, cfg.serviceTier) !== cfg.serviceTier) {
        lines.push(
          "openInline." +
            setting +
            " does not support the selected service tier in this mode. Using the provider default.",
        );
      }
    }
  }
  for (const [option, required] of [
    ["crossEditorCache", "completionCache"],
    ["resumePartialCompletions", "completionCache"],
    ["streamHandoff", "completionCache"],
    ["additionalDefinitions", "additionalLanguages"],
    ["goMethodSignatures", "definitions"],
    ["goRelatedTypes", "definitions"],
    ["goMemberValidation", "definitions"],
  ] as const) {
    if (cfg[option] && !cfg[required]) {
      lines.push(`openInline.${option} is inactive because openInline.${required} is off.`);
    }
  }

  if (cfg.additionalDefinitions && cfg.additionalLanguages && !cfg.code) {
    lines.push("openInline.additionalDefinitions is inactive because openInline.code is off.");
  }
  const redundant = redundantGenericLanguages(cfg);
  if (redundant.length) {
    lines.push(
      "Remove built-in IDs from openInline.genericLanguages (" +
        redundant.join(", ") +
        ")." +
        (redundant.includes("markdown")
          ? " Use openInline.markdown to control Markdown suggestions."
          : ""),
    );
  }
  for (const language of modelLanguages(cfg)) {
    const issue = languageSupportIssue(language, cfg);
    if (issue) {
      const { setting } = modelRoute(cfg, language);
      lines.push("openInline." + setting + " is inactive. " + issue.hint);
    }
  }
  for (const language of Object.keys(cfg.languageSettings)) {
    const issue = languageSupportIssue(language, cfg);
    if (issue) {
      lines.push("openInline.languageSettings." + language + " is inactive. " + issue.hint);
    }
  }

  const missing = languagesWithoutModel(cfg);
  if (missing.length) {
    lines.push(
      "No model selected for " + missing.join(", ") + ". Select a model in Quick Settings.",
    );
  }

  if (!vs.workspace.isTrusted) {
    return [...lines, "Restricted Mode. OpenInline requires a trusted workspace."].join("\n");
  }

  lines.push(await editorCheck(cfg));
  if (cfg.enabled && !cfg.autoTrigger) {
    lines.push("Automatic suggestions are off. Use OpenInline: Trigger Completion.");
  } else if (cfg.enabled && cfg.economyMode !== "off") {
    lines.push(
      "Economy Mode (" +
        cfg.economyMode +
        ") can skip automatic requests. Use OpenInline: Trigger Completion to bypass the delay.",
    );
  }

  const current = () => runtime.config === cfg;
  const result = await discoverModels(ctx.secrets, cfg, signal, current);
  if (!result || signal.aborted || !current()) return changed;

  if (result.kind === "storage") {
    if (status !== "Credential unavailable") lines.push(advice("Credential unavailable"));
    return lines.join("\n");
  }

  lines.push(
    result.hasKey
      ? "An API key is stored for this endpoint."
      : "No API key is stored for this endpoint. Local servers may allow anonymous access.",
  );

  if (result.kind === "success") {
    const { ids } = result;
    lines.push("GET /models succeeded. Listed models: " + ids.length + ".");
    const routes = activeRoutes(cfg);
    for (const [setting, model] of routes) {
      lines.push(
        "openInline." +
          setting +
          (ids.includes(model)
            ? " is listed."
            : " is absent from the list. Verify the configured ID with the server."),
      );
    }
    if (routes.size) {
      lines.push("To test generation, run OpenInline: Trigger Completion in a configured file.");
    }
  } else {
    const status = failureStatus(result.error);
    const hint =
      status === "Timed out"
        ? "Model discovery exceeded five seconds. Check the server from this extension host."
        : advice(status);
    lines.push("GET /models failed: " + status + ". " + hint);
  }
  return lines.join("\n");
}
