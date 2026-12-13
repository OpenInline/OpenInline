import * as vs from "vscode";
import { validateTemplate, type Multiline, type Preset, type Template } from "./fim";
import { endpoint, EndpointError } from "./transport";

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

export function isLanguageMap(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([language, model]) =>
      /^[a-zA-Z0-9_+.-]+$/.test(language) &&
      language !== "__proto__" &&
      typeof model === "string" &&
      model.trim().length > 0,
  );
}

export function settings() {
  const template = read<Template>("template");
  const customTemplate = read<string>("customTemplate");
  const multiline = read<Multiline>("multiline");
  const context = read<Preset>("context");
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
      "use an array of literal language IDs, such as rust.",
    );
  }

  const overrides = read<unknown>("languageModels");
  if (!isLanguageMap(overrides)) {
    throw new SettingError("languageModels", "use literal language IDs and nonempty model IDs.");
  }
  const languageModels: Record<string, string> = {};
  for (const [language, model] of Object.entries(overrides)) {
    languageModels[language] = model.trim();
  }

  return {
    ...destination(),
    languageModels,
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
    showModelInStatusBar: read<boolean>("showModelInStatusBar"),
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

export type Settings = ReturnType<typeof settings>;

export function timeoutBounds() {
  const { minimum, maximum } = properties[section + ".timeoutMs"]!;
  return { minimum: minimum!, maximum: maximum! };
}
