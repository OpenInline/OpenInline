import * as vs from "vscode";
import { isDeepStrictEqual } from "node:util";
import {
  languageIds,
  languageSupportIssue,
  languagesWithoutModel,
  modelLanguages,
  modelRoute,
} from "./languages";
import { supportsDefinitions } from "./request";
import { read, settings, type Settings, updateUserSetting } from "./settings";
import { setupOptions, steps, type Options, type Switch } from "./setupOptions";
import { isLoopback, validModelId } from "./transport";

const welcomeKey = "guidedSetup.invitation";
const reminderDelay = 7 * 24 * 60 * 60 * 1000;
type Invitation = "offered" | "dismissed" | "opened" | number;
let running = false;
let saving = false;

export function savingSetup() {
  return saving;
}

// 0.9.0 stored an invitation marker before version tracking existed.
export function hasSetupMarker(state: vs.Memento) {
  const marker = state.get<Invitation>(welcomeKey);
  return marker === "offered" || marker === "dismissed" || marker === "opened";
}

export async function offerSetup(state: vs.Memento, viewChangelog?: () => Promise<void>) {
  try {
    if (running) return true;
    const invitation = state.get<Invitation>(welcomeKey);
    if (invitation !== undefined && (typeof invitation !== "number" || invitation > Date.now())) {
      return false;
    }
    // A dismissed notification must not come back on each launch or update.
    await state.update(welcomeKey, "offered");
    if (running) return true;
    const action = await vs.window.showInformationMessage(
      viewChangelog
        ? "Autocomplete is paused. Review optional settings in Guided Setup or see what’s new in OpenInline."
        : "OpenInline has optional settings for performance, languages and privacy. Review them in Guided Setup.",
      "Guided Setup",
      ...(viewChangelog ? ["View Changelog"] : []),
      "Not Now",
      "Don't Show Again",
    );
    // Opening the wizard manually while the notification is visible wins.
    if (running || state.get(welcomeKey) !== "offered") return true;
    if (action === "Guided Setup") await vs.commands.executeCommand("openInline.guidedSetup");
    if (action === "View Changelog") await viewChangelog?.();
    if (action === "Not Now") await state.update(welcomeKey, Date.now() + reminderDelay);
    if (action === "Don't Show Again") await state.update(welcomeKey, "dismissed");
  } catch {
    // Profile storage is optional. The command remains available.
  }
  return true;
}

async function rememberSetup(state: vs.Memento) {
  try {
    const invitation = state.get<Invitation>(welcomeKey);
    if (invitation !== "dismissed" && invitation !== "opened") {
      await state.update(welcomeKey, "opened");
    }
  } catch {
    // A profile write failure must not block manual setup.
  }
}

type Action = "next" | "back" | "skip" | "models";
interface Row extends vs.QuickPickItem {
  action: Action | Switch | "economyMode";
}
interface ReviewRow extends vs.QuickPickItem {
  action: "apply" | "check" | "finish" | "back" | number;
}

function switches(options: Options) {
  return Object.keys(options) as Switch[];
}

function pageRows(step: number, draft: Settings, options: Options) {
  const rows: Row[] = [];
  for (const key of switches(options)) {
    const option = options[key];
    if (option.step !== step) continue;
    if (step === 1 && (!draft.code || !supportsDefinitions(draft))) continue;
    if (key === "warmUpModel" && draft.apiMode !== "fim") continue;
    if (key === "additionalLanguages" && !draft.code) continue;
    if (key === "additionalDefinitions" && (!draft.code || !supportsDefinitions(draft))) continue;
    if (option.requires && !draft[option.requires]) continue;
    const on = draft[key];
    rows.push({
      action: key,
      label: (on ? "$(check) " : "$(circle-large-outline) ") + option.label,
      description: (on ? "On" : "Off") + (option.recommended ? " · Recommended" : ""),
      detail: option.detail,
    });
  }
  if (step === 0) {
    rows.push({
      action: "economyMode",
      label: "$(watch) Economy Mode",
      description: draft.economyMode,
      detail:
        "Select to cycle through Off, Moderate and Aggressive. Higher modes delay automatic requests and allow more cached suggestions.",
    });
  }
  if (step === 2) {
    rows.push({
      action: "models",
      label: "$(server) Choose models by language…",
      description: draft.model || "No default model",
      detail: "Enter IDs offline. Choosing a model never enables a language.",
    });
  }
  rows.push(
    { label: step === steps.length - 1 ? "Review changes" : "Next", action: "next" },
    { label: "Skip this step", description: "Keep saved settings for this step", action: "skip" },
  );
  if (step) rows.push({ label: "Back", action: "back" });
  return rows;
}

function modelLabel(cfg: Settings, language: string) {
  const { setting, model } = modelRoute(cfg, language);
  if (setting === "model") return "Default · " + (model || "Not set");
  if (setting === "markdownModel") return "Legacy · " + model;
  return model;
}

async function chooseModel(draft: Settings) {
  const supported = languageIds({
    ...draft,
    code: true,
    markdown: true,
    additionalLanguages: true,
  });
  const languages = new Set([...supported, ...modelLanguages(draft)]);
  languages.delete("__proto__");
  const models = [
    { label: "Default model", description: draft.model || "Not set", language: undefined },
    ...Array.from(languages, (language) => ({
      label: "Model for " + language,
      description: modelLabel(draft, language),
      detail: languageSupportIssue(language, draft)?.hint,
      language,
    })),
  ];

  while (true) {
    const choice = await vs.window.showQuickPick(models, {
      ignoreFocusOut: true,
      title: "Guided Setup · Models",
      placeHolder: "Choose a setting to edit without contacting your server",
    });
    if (!choice) return;

    const { language } = choice;
    const override = language && Object.hasOwn(draft.languageModels, language);
    const id = await vs.window.showInputBox({
      ignoreFocusOut: true,
      title: "Guided Setup · " + choice.label,
      value: language ? (override ? draft.languageModels[language] : "") : draft.model,
      prompt: language
        ? "Enter a model ID or leave blank to inherit the saved fallback."
        : "Enter the default model ID. Use Quick Settings to browse server models.",
      validateInput: (text) =>
        validModelId(text, !!language) ? undefined : "Enter a single-line model ID.",
    });
    if (id === undefined) continue;
    if (!validModelId(id, !!language)) return;
    if (!language) draft.model = id.trim();
    else if (id.trim()) draft.languageModels[language] = id.trim();
    else delete draft.languageModels[language];
    return;
  }
}

function reviewRows(original: Settings, draft: Settings, options: Options) {
  const rows: ReviewRow[] = [];
  for (const key of switches(options)) {
    if (draft[key] === original[key]) continue;
    const option = options[key];
    rows.push({
      action: option.step,
      label: option.label,
      description: draft[key] ? "Off → On" : "On → Off",
      detail: option.detail,
    });
  }
  if (draft.economyMode !== original.economyMode) {
    rows.push({
      action: 0,
      label: "Economy Mode",
      description: original.economyMode + " → " + draft.economyMode,
      detail: draft.completionCache ? options.completionCache.detail : undefined,
    });
  }
  if (draft.model !== original.model) {
    rows.push({
      action: 2,
      label: "Default model",
      detail: (original.model || "Not set") + " → " + draft.model,
    });
  }
  for (const language of new Set([...modelLanguages(original), ...modelLanguages(draft)])) {
    if (draft.languageModels[language] === original.languageModels[language]) continue;
    rows.push({
      action: 2,
      label: "Model for " + language,
      detail: modelLabel(original, language) + " → " + modelLabel(draft, language),
    });
  }
  const hasChanges = rows.length > 0;
  const missing = languagesWithoutModel(draft);
  if (draft.enabled && missing.length) {
    rows.unshift({
      label: "$(warning) No model selected for " + missing.join(", "),
      detail: "Choose a default or language model in step 3. Suggestions need a model.",
      action: 2,
    });
  }

  if (hasChanges) {
    rows.push({
      label: "Apply changes",
      action: "apply",
      description: "Save to User Settings",
      detail:
        draft.enabled && draft.apiMode === "fim" && draft.warmUpModel
          ? "Applying may warm the active model immediately."
          : undefined,
    });
  } else {
    rows.push({ label: "Finish", action: "finish", description: "No changes" });
  }
  rows.push({
    label: hasChanges ? "Apply and check connection" : "Check connection",
    detail:
      "Request the model list from " + new URL(draft.base).host + " without sending file contents.",
    action: "check",
  });
  rows.push({ label: "Back", action: "back" });
  return rows;
}

// Editing one route must preserve the exact stored IDs of other languages.
// settings() normalizes surrounding whitespace for use in requests.
function updatedModels(original: Settings, draft: Settings) {
  const stored = read<Record<string, string>>("languageModels");
  const result = { ...draft.languageModels };
  for (const [language, id] of Object.entries(result)) {
    if (original.languageModels[language] === id) result[language] = stored[language]!;
  }
  return result;
}

async function save(original: Settings, draft: Settings, options: Options) {
  const expected = { ...original };
  const changed = switches(options).filter((key) => original[key] !== draft[key]);
  // Disable autocomplete first or enable it last. A partial save must
  // never start requests with a model or privacy setting still pending.
  const keys: (Switch | "economyMode" | "model" | "languageModels")[] = [];
  if (original.enabled && !draft.enabled) keys.push("enabled");
  keys.push(...changed.filter((key) => key !== "enabled" && !draft[key]));
  if (original.economyMode !== draft.economyMode) keys.push("economyMode");
  if (original.model !== draft.model) keys.push("model");
  if (!isDeepStrictEqual(original.languageModels, draft.languageModels)) {
    keys.push("languageModels");
  }
  keys.push(...changed.filter((key) => draft[key] && key !== "warmUpModel" && key !== "enabled"));
  if (draft.warmUpModel && !original.warmUpModel) keys.push("warmUpModel");
  if (draft.enabled && !original.enabled) keys.push("enabled");

  saving = true;
  try {
    for (const key of keys) {
      if (!isDeepStrictEqual(settings(), expected)) {
        void vs.window.showWarningMessage(
          "OpenInline settings changed during setup. Saving stopped. Review User Settings before trying again.",
        );
        return;
      }
      const value = key === "languageModels" ? updatedModels(original, draft) : draft[key];
      await updateUserSetting(key, value);
      Object.assign(expected, { [key]: draft[key] });
    }
    if (!isDeepStrictEqual(settings(), draft)) throw new Error("Settings changed");
    vs.window.setStatusBarMessage("OpenInline · Setup saved", 3000);
    return true;
  } catch {
    void vs.window.showErrorMessage(
      "OpenInline couldn’t save all changes. Check User Settings before running Guided Setup again.",
    );
  } finally {
    saving = false;
  }
}

function stepHint(step: number, draft: Settings) {
  if (step === 0 && !draft.completionCache) return "Turn on Completion Cache to see reuse options.";
  if (step === 1) {
    if (!draft.code) return "Go context is inactive. Turn on Code in Quick Settings first.";
    if (!supportsDefinitions(draft))
      return "Your custom template needs {{context}} for Go definitions.";
    if (!draft.definitions) return "Turn on Definitions to see Go Related Types.";
  }
  if (step === 2 && !draft.code)
    return "Enable Code in Quick Settings to add programming languages.";
  return "Select a setting to toggle it. Esc discards all changes.";
}

// Keep focus on a switch across edits. Model entry opens its own input, so
// close the picker before handing control to the next part of the wizard.
function editStep(
  step: number,
  draft: Settings,
  options: Options,
  destination: string,
  original: Settings,
) {
  return new Promise<Action | undefined>((resolve) => {
    const pick = vs.window.createQuickPick<Row>();
    pick.title = "OpenInline · " + steps[step] + " · " + destination;
    pick.ignoreFocusOut = true;
    pick.step = step + 1;
    pick.totalSteps = steps.length;
    const refresh = (focus?: Switch | "economyMode") => {
      pick.placeholder = stepHint(step, draft);
      pick.value = "";
      pick.items = pageRows(step, draft, options);
      const active = pick.items.find((row) => row.action === focus);
      if (active) pick.activeItems = [active];
    };

    pick.onDidHide(() => {
      resolve(undefined);
      pick.dispose();
    });
    pick.onDidAccept(() => {
      const action = (pick.selectedItems[0] ?? pick.activeItems[0])?.action;
      if (!action) return;
      if (action === "next" || action === "back" || action === "skip" || action === "models") {
        resolve(action);
        pick.hide();
        return;
      }
      if (action === "economyMode") {
        const next = { off: "moderate", moderate: "aggressive", aggressive: "off" } as const;
        draft.economyMode = next[draft.economyMode];
        refresh(action);
        return;
      }
      draft[action] = !draft[action];
      // Hiding a group discards pending changes to its dependent switches.
      if (!draft[action]) {
        for (const key of switches(options)) {
          if (options[key].requires === action) draft[key] = original[key];
        }
      }
      refresh(action);
    });
    refresh();
    pick.show();
  });
}

export async function guidedSetup(
  state: vs.Memento,
  onSaved: () => void,
  checkConnection: () => Promise<void>,
) {
  if (running) return;
  running = true;
  try {
    const original = settings();
    const draft = { ...original, languageModels: { ...original.languageModels } };
    const url = new URL(original.base);
    const remote = !isLoopback(url.hostname);
    const options: Options = setupOptions(draft, remote);
    const destination = (remote ? "Remote HTTPS" : "Loopback") + " · " + url.host;
    // Opening setup manually also counts if the invitation was deferred.
    void rememberSetup(state);

    async function review() {
      const choice = await vs.window.showQuickPick(reviewRows(original, draft, options), {
        ignoreFocusOut: true,
        title: "OpenInline · Review changes · " + destination,
        placeHolder: "Select a change to revisit it, or press Esc to discard",
      });
      if (!choice || choice.action === "finish") return;
      if (choice.action === "back") return steps.length - 1;
      if (typeof choice.action === "number") return choice.action;

      if (!isDeepStrictEqual(original, draft)) {
        if (!(await save(original, draft, options))) return;
        onSaved();
      }
      if (choice.action !== "check") return;

      // A different endpoint may have been selected while reviewing an unchanged draft.
      if (!isDeepStrictEqual(settings(), draft)) {
        void vs.window.showWarningMessage(
          "OpenInline settings changed. Review them before checking the connection.",
        );
        return;
      }
      await checkConnection();
    }

    let step = 0;
    while (true) {
      if (step === steps.length) {
        const revisit = await review();
        if (revisit === undefined) return;
        step = revisit;
        continue;
      }

      const action = await editStep(step, draft, options, destination, original);
      if (!action) return;
      if (action === "models") {
        await chooseModel(draft);
        continue;
      }
      if (action === "skip") {
        for (const key of switches(options)) {
          if (options[key].step === step) draft[key] = original[key];
        }
        if (step === 0) draft.economyMode = original.economyMode;
        if (step === 2) {
          draft.model = original.model;
          draft.languageModels = { ...original.languageModels };
        }
      }
      step += action === "back" ? -1 : 1;
    }
  } finally {
    running = false;
  }
}
