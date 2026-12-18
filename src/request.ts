import type { DocumentReader } from "./document";
import { promptFor, type Gap, type Snippet } from "./fim";
import { guidedInput, type Guidance } from "./guidance";
import { infillPrompt } from "./infill";
import { modelFor, rulesFor } from "./languages";
import type { Snapshot } from "./session";
import type { Settings } from "./settings";

type View = NonNullable<ReturnType<DocumentReader["read"]>>;

export function supportsDefinitions(cfg: Settings) {
  return (
    cfg.apiMode === "responses" ||
    cfg.apiMode === "anthropic" ||
    cfg.template !== "custom" ||
    cfg.customTemplate.includes("{{context}}")
  );
}

export function planRequest(
  cfg: Settings,
  language: string,
  selectedText?: string,
  guidance?: Guidance,
  oneTimeModel?: string,
  goal?: string,
) {
  const rules = rulesFor(language, cfg);
  if (!rules) return;

  const selectedModel = modelFor(cfg, language);
  if (!selectedModel) return;
  const model = oneTimeModel ?? selectedModel;

  const overrides =
    cfg.languageSettings && Object.hasOwn(cfg.languageSettings, language)
      ? cfg.languageSettings[language]
      : undefined;
  const maxTokens =
    overrides?.maxTokens ?? (rules === "markdown" ? cfg.markdownMaxTokens : cfg.maxTokens);
  const options =
    !overrides && model === cfg.model && maxTokens === cfg.maxTokens
      ? cfg
      : { ...cfg, ...overrides, model, maxTokens };
  const template =
    cfg.apiMode === "responses" || cfg.apiMode === "anthropic" ? "responses" : cfg.template;
  const selected = selectedText !== undefined;
  const definitions =
    rules === "go"
      ? cfg.definitions
      : rules !== "markdown" && rules !== "generic" && cfg.additionalDefinitions;

  return {
    rules,
    options,
    selectedText,
    reuse: cfg.completionCache && !guidance && !oneTimeModel,
    lookup:
      !!definitions && options.relatedContextBytes !== 0 && !selected && supportsDefinitions(cfg),
    offerGuard: rules === "go" && !selected,

    // Guidance changes the prompt only. Keep the real gap for stopping and deduplication.
    prompt(gap: Gap, snippets: Snippet[], fileName: string) {
      const hints = guidance ?? (goal && !oneTimeModel ? { convention: goal } : undefined);
      const input =
        hints && rules !== "generic"
          ? guidedInput(gap, snippets, rules, hints, template)
          : { gap, snippets };

      if (template === "responses") return infillPrompt(language, input.gap, input.snippets);
      return promptFor(
        input.gap,
        template,
        input.snippets,
        fileName,
        cfg.customTemplate,
        rules === "python" ? "# " : "// ",
      );
    },
  };
}

export type RequestPlan = NonNullable<ReturnType<typeof planRequest>>;

export function snapshotFor(
  view: View,
  file: { folder: string; uri: string; language: string; version: number },
  selectedText?: string,
): Snapshot {
  const selected = selectedText !== undefined;

  // The provider clears its session on every configuration or credential change.
  // Within a session, only a whole-file view can ignore out-of-window edits.
  const scope = JSON.stringify([
    file.folder,
    file.uri,
    file.language,
    selectedText,
    view.whole && !selected ? null : view.generation,
    view.start,
  ]);

  const historyVersion = view.whole ? 0 : file.version;
  return {
    scope,
    left: view.left + (selectedText ?? ""),
    right: view.right,
    markdownFence: view.markdownFence,
    historyVersion: selected ? undefined : historyVersion,
  };
}
