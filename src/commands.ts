import * as vs from "vscode";
import { guidedSetup } from "./guidedSetup";
import { migrateDeprecatedSettings } from "./migrations";
import { activeLanguage, createModelCommands, type ModelRuntime } from "./modelCommands";
import { quickSettings } from "./quickSettings";
import { builtInRules, canSelectModel } from "./languages";
import {
  destination,
  read,
  section,
  secretName,
  SettingError,
  settings,
  timeoutBounds,
  tunable,
  optionSpec,
  updateUserSetting,
} from "./settings";
import { HttpError } from "./transport";

interface CommandActions {
  setGoal: (clear: boolean) => Promise<void>;
  acceptPortion: () => Promise<void>;
  undoPortion: () => Promise<void>;
  runtime: ModelRuntime;
  setupSaved: () => void;
  stats: () => void;
  manageStats: (action: "sort" | "reset" | "export") => unknown;
  completeOnce: (chooseModel?: (current: string) => Promise<string | undefined>) => unknown;
  cancelPending: () => void;
  diagnostics: () => Promise<string>;
  lastCompletion: () => string;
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
  if (value !== undefined) await updateUserSetting("timeoutMs", Number(value));
}

const budgetHints: Record<string, string> = {
  relatedContextBytes: "UTF-8 bytes. Zero skips lookup. ",
  lookupMs: "Lookup time in milliseconds. ",
  prefixCharacters: "UTF-16 units. Zero uses the preset. ",
  suffixCharacters: "UTF-16 units. Zero uses the preset. ",
};

async function tuneLanguage(runtime: ModelRuntime) {
  const language = activeLanguage();
  const cfg = settings();
  if (!language || !canSelectModel(language, cfg) || language === "__proto__") {
    void vs.window.showInformationMessage("Open a supported file to tune its language settings.");
    return;
  }

  const signal = runtime.configurationSignal;
  const current = () => !signal.aborted && activeLanguage() === language;
  const markdown = language === "markdown";
  const overrides = { ...cfg.languageSettings[language] };
  const supportsLookup = !markdown && !!builtInRules(language);
  const choices = [...tunable]
    .filter(
      (key) =>
        (supportsLookup || (key !== "relatedContextBytes" && key !== "lookupMs")) &&
        !(key === "multiline" && markdown) &&
        !(key === "temperature" && cfg.apiMode === "responses"),
    )
    .map((key) => {
      const inherited = markdown && key === "maxTokens" ? cfg.markdownMaxTokens : cfg[key];
      return {
        label: key,
        key,
        inherited,
        description: overrides[key]?.toString() ?? "Inherited · " + inherited,
      };
    });

  const choice = await vs.window.showQuickPick(choices, {
    title: "Tune suggestions for " + language,
  });
  if (!choice || !current()) return;

  const { key, inherited } = choice;
  const spec = optionSpec(key);
  const title = language + " · " + key;
  let value: number | string | undefined;

  if (spec.enum) {
    const pick = await vs.window.showQuickPick(
      [
        { label: "Use inherited value", description: String(inherited), value: undefined },
        ...spec.enum.map((value) => ({ label: value, value })),
      ],
      { title },
    );
    if (!pick) return;
    value = pick.value;
  } else {
    const hint = budgetHints[key] ?? "";
    const prompt =
      hint +
      "Enter " +
      spec.minimum +
      " to " +
      spec.maximum +
      " or leave blank to inherit " +
      inherited +
      ".";
    const validateInput = (text: string) => {
      if (!text.trim()) return;
      const numericValue = Number(text);
      if (
        !Number.isFinite(numericValue) ||
        numericValue < spec.minimum! ||
        numericValue > spec.maximum! ||
        (spec.type === "integer" && !Number.isInteger(numericValue))
      ) {
        return prompt;
      }
    };
    const input = await vs.window.showInputBox({
      title,
      prompt,
      value: overrides[key]?.toString() ?? "",
      validateInput,
    });
    if (input === undefined || validateInput(input)) return;
    if (input.trim()) value = Number(input);
  }

  if (!current()) return;

  const next = { ...settings().languageSettings };
  const updated = { ...next[language], [key]: value };
  if (value === undefined) delete updated[key];
  if (Object.keys(updated).length) next[language] = updated;
  else delete next[language];
  await updateUserSetting("languageSettings", Object.keys(next).length ? next : undefined);
}

async function openQuickSettings(models: ReturnType<typeof createModelCommands>) {
  let cfg;
  try {
    cfg = settings();
  } catch {
    return vs.commands.executeCommand("openInline.settings");
  }

  const language = activeLanguage();
  const action = await quickSettings(
    cfg,
    language,
    async (key, value) => {
      await updateUserSetting(key, value);
      return settings();
    },
    models.previousModel(cfg, language),
  );

  switch (action) {
    case undefined:
      return;
    case "model":
      return models.selectModel();
    case "markdownModel":
      return models.selectModel("markdown");
    case "languageModel":
      if (language) await models.selectModel(language);
      return;
    case "tuneLanguage":
      if (language === activeLanguage()) {
        await vs.commands.executeCommand(section + ".tuneLanguage");
      }
      return;
    case "resetModel":
      return models.resetModel();
    case "switchToPreviousModel":
      if (activeLanguage() === language) await models.switchToPreviousModel();
      return;
    case "timeoutMs":
      return editTimeout();
    default:
      return vs.commands.executeCommand(section + "." + action);
  }
}

export function registerCommands(ctx: vs.ExtensionContext, actions: CommandActions) {
  const { runtime, stats, completeOnce, cancelPending, diagnostics } = actions;
  const models = createModelCommands(ctx, runtime);

  function command(name: string, action: () => unknown) {
    const registration = vs.commands.registerCommand(section + "." + name, async () => {
      try {
        return await action();
      } catch (err) {
        const message =
          err instanceof HttpError || err instanceof SettingError
            ? err.message
            : "Check User Settings, endpoint permissions, API key and server.";
        void vs.window.showErrorMessage("OpenInline — " + message);
      }
    });
    ctx.subscriptions.push(registration);
  }

  command("settings", () =>
    vs.commands.executeCommand("workbench.action.openSettings", "@ext:" + ctx.extension.id),
  );
  command("setSessionGoal", () => actions.setGoal(false));
  command("clearSessionGoal", () => actions.setGoal(true));
  command("acceptPortion", actions.acceptPortion);
  command("undoPortion", actions.undoPortion);
  command("stats", stats);
  command("tuneLanguage", () => tuneLanguage(runtime));
  command("sortStats", () => actions.manageStats("sort"));
  command("resetStats", () => actions.manageStats("reset"));
  command("exportStats", () => actions.manageStats("export"));
  command("diagnostics", diagnostics);
  command("lastCompletion", () => {
    const message = actions.lastCompletion();
    void vs.window.showInformationMessage("OpenInline — " + message);
    return message;
  });
  command("migrateDeprecatedSettings", migrateDeprecatedSettings);
  command("completeWithInstructions", () => completeOnce());
  command("completeWithAnotherModel", () => completeOnce(models.chooseOnce));
  command("toggle", () => updateUserSetting("enabled", !read<boolean>("enabled")));
  command("guidedSetup", () =>
    guidedSetup(ctx.globalState, actions.setupSaved, models.checkConnection),
  );
  command("quickSettings", () => openQuickSettings(models));
  command("switchToPreviousModel", models.switchToPreviousModel);
  command("selectModel", () => models.selectModel());
  command("check", models.checkConnection);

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
}
