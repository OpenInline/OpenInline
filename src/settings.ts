import type { EconomyMode } from "./economy";
import * as vs from "vscode";
import type { ApiMode, ServiceTier } from "./hosted";
import type { PortionMode } from "./portions";
import { validateTemplate, type Multiline, type Preset, type Template } from "./fim";
import { CredentialError, endpoint, EndpointError, validModelId } from "./transport";

export const section = "openInline";
export const secretName = (base: string) => section + ".token." + base;

export async function readCredential(secrets: vs.SecretStorage, base: string) {
  try {
    return await secrets.get(secretName(base));
  } catch {
    // Keep platform-specific errors and storage details out of the UI.
    throw new CredentialError();
  }
}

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

  validate(name, value);
  return value as T;
}

function validate(key: string, value: unknown, name = key) {
  const spec = properties[section + "." + key]!;
  if (typeof value !== typeof spec.default || (spec.type === "array" && !Array.isArray(value))) {
    throw new SettingError(
      name,
      "expected " + (spec.type === "integer" ? "a whole number" : spec.type) + ".",
    );
  }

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

  if (spec.enum && !spec.enum.includes(String(value))) {
    throw new SettingError(name, "choose " + spec.enum.join(", ") + ".");
  }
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

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function languageId(id: string) {
  return /^[a-zA-Z0-9_+.-]+$/.test(id) && id !== "__proto__";
}

export function isLanguageMap(value: unknown): value is Record<string, string> {
  return (
    isObject(value) &&
    Object.entries(value).every(([language, model]) => languageId(language) && validModelId(model))
  );
}

interface LanguageSettings {
  context?: Preset;
  prefixCharacters?: number;
  suffixCharacters?: number;
  relatedContextBytes?: number;
  lookupMs?: number;
  maxTokens?: number;
  temperature?: number;
  debounceMs?: number;
  multiline?: Multiline;
}

export const tunable = new Set<keyof LanguageSettings>([
  "context",
  "prefixCharacters",
  "suffixCharacters",
  "relatedContextBytes",
  "lookupMs",
  "maxTokens",
  "temperature",
  "debounceMs",
  "multiline",
]);

export function optionSpec(key: keyof LanguageSettings) {
  return properties[section + "." + key]!;
}

function readLanguageSettings(): Record<string, LanguageSettings> {
  const overrides = read<unknown>("languageSettings");
  if (!isObject(overrides)) {
    throw new SettingError("languageSettings", "use an object keyed by VS Code language ID.");
  }

  for (const [id, options] of Object.entries(overrides)) {
    if (!languageId(id) || !isObject(options)) {
      throw new SettingError("languageSettings", "use a settings object for each language ID.");
    }
    for (const [key, value] of Object.entries(options)) {
      if (!tunable.has(key as keyof LanguageSettings)) {
        throw new SettingError(
          "languageSettings." + id,
          "choose only " + [...tunable].join(", ") + ".",
        );
      }
      validate(key, value, "languageSettings." + id + "." + key);
    }
  }
  return overrides as Record<string, LanguageSettings>;
}

function optionalModel(name: "model" | "markdownModel") {
  const value = read<string>(name);
  if (!validModelId(value, true)) {
    throw new SettingError(name, "use a single-line model ID without control characters.");
  }
  return value.trim();
}

export function settings() {
  const template = read<Template>("template");
  const customTemplate = read<string>("customTemplate");
  const multiline = read<Multiline>("multiline");
  const context = read<Preset>("context");
  const apiMode = read<ApiMode>("apiMode");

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
  if (!Array.isArray(exclude) || !exclude.every((x) => typeof x === "string")) {
    throw new SettingError("exclude", "use an array of glob strings.");
  }

  const genericLanguages = read<string[]>("genericLanguages");
  if (
    !Array.isArray(genericLanguages) ||
    !genericLanguages.every((id) => typeof id === "string" && /^[a-zA-Z0-9_+.-]+$/.test(id))
  ) {
    throw new SettingError(
      "genericLanguages",
      "use an array of literal language IDs, such as ruby.",
    );
  }

  const overrides = read<unknown>("languageModels");
  if (!isLanguageMap(overrides)) {
    throw new SettingError(
      "languageModels",
      "use literal language IDs and nonempty model IDs without control characters or line breaks.",
    );
  }
  const languageModels: Record<string, string> = {};
  for (const [language, model] of Object.entries(overrides)) {
    languageModels[language] = model.trim();
  }

  return {
    ...destination(),
    languageModels,
    languageSettings: readLanguageSettings(),
    apiMode,
    serviceTier: read<ServiceTier>("serviceTier"),
    responsesWebSocket: read<boolean>("responsesWebSocket"),
    code: read<boolean>("code"),
    markdown: read<boolean>("markdown"),
    markdownModel: optionalModel("markdownModel"),
    markdownMaxTokens: read<number>("markdownMaxTokens"),
    additionalLanguages: read<boolean>("additionalLanguages"),
    genericLanguages,
    template,
    customTemplate,
    multiline,
    context,
    exclude,
    model: optionalModel("model"),
    enabled: read<boolean>("enabled"),
    definitions: read<boolean>("definitions"),
    additionalDefinitions: read<boolean>("additionalDefinitions"),
    relatedContextBytes: read<number>("relatedContextBytes"),
    goMemberValidation: read<boolean>("goMemberValidation"),
    goMethodSignatures: read<boolean>("goMethodSignatures"),
    goRelatedTypes: read<boolean>("goRelatedTypes"),
    inputPricePerMillion: read<number>("inputPricePerMillion"),
    cachedInputPricePerMillion: read<number>("cachedInputPricePerMillion"),
    cacheWrite30mPricePerMillion: read<number>("cacheWrite30mPricePerMillion"),
    cacheWrite12hPricePerMillion: read<number>("cacheWrite12hPricePerMillion"),
    outputPricePerMillion: read<number>("outputPricePerMillion"),
    showWhatsNew: read<boolean>("showWhatsNew"),
    showModelInStatusBar: read<boolean>("showModelInStatusBar"),
    metrics: read<boolean>("metrics"),
    metricsHistorySize: read<number>("metricsHistorySize"),
    partialAcceptance: read<PortionMode>("partialAcceptance"),
    autoTrigger: read<boolean>("autoTrigger"),
    completionCache: read<boolean>("completionCache"),
    crossEditorCache: read<boolean>("crossEditorCache"),
    resumePartialCompletions: read<boolean>("resumePartialCompletions"),
    streamHandoff: read<boolean>("streamHandoff"),
    pauseOnBattery: read<boolean>("pauseOnBattery"),
    warmUpModel: read<boolean>("warmUpModel"),
    lookupMs: read<number>("lookupMs"),
    timeoutMs: read<number>("timeoutMs"),
    economyMode: read<EconomyMode>("economyMode"),
    debounceMs: read<number>("debounceMs"),
    maxTokens: read<number>("maxTokens"),
    temperature: read<number>("temperature"),
    prefixCharacters: read<number>("prefixCharacters"),
    suffixCharacters: read<number>("suffixCharacters"),
  };
}

export type Settings = ReturnType<typeof settings>;

// The normalized endpoint fields are not VS Code setting names.
type SettingKey = Exclude<keyof Settings, "base" | "allowRemote">;

export function updateUserSetting<K extends SettingKey>(key: K, value: Settings[K] | undefined) {
  return vs.workspace.getConfiguration(section).update(key, value, vs.ConfigurationTarget.Global);
}

export function timeoutBounds() {
  const { minimum, maximum } = properties[section + ".timeoutMs"]!;
  return { minimum: minimum!, maximum: maximum! };
}
