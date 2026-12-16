import { extname } from "node:path";

export interface LanguageOptions {
  code: boolean;
  markdown: boolean;
  additionalLanguages: boolean;
  genericLanguages: string[];
}
export type Rules =
  "go" | "markdown" | "generic" | "rust" | "python" | "java" | "javascript" | "typescript";
const markdownFiles = new Set([
  ".md",
  ".mkd",
  ".mkdn",
  ".mdwn",
  ".mdown",
  ".markdown",
  ".markdn",
  ".mdtxt",
  ".mdtext",
]);
const additional = new Map<string, { rules: Rules; extensions: string[] }>([
  ["typescript", { rules: "typescript", extensions: [".ts", ".cts", ".mts"] }],
  ["typescriptreact", { rules: "typescript", extensions: [".tsx"] }],
  ["javascript", { rules: "javascript", extensions: [".js", ".mjs", ".cjs"] }],
  ["javascriptreact", { rules: "javascript", extensions: [".jsx"] }],
  ["python", { rules: "python", extensions: [".py", ".pyi", ".pyw"] }],
  ["java", { rules: "java", extensions: [".java"] }],
  ["rust", { rules: "rust", extensions: [".rs"] }],
]);

export const additionalWatchPattern =
  "**/*.{" +
  [...additional.values()]
    .flatMap(({ extensions }) => extensions.map((ext) => ext.slice(1)))
    .join(",") +
  "}";

export function additionalLanguageForPath(path: string) {
  const ext = extname(path).toLowerCase();
  for (const [id, entry] of additional) {
    if (entry.extensions.includes(ext)) return id;
  }
}

// JSX and TSX providers often return ordinary JS or TS declarations.
export function definitionLanguage(language: string, path: string) {
  const rules = additional.get(language)?.rules;
  if (!rules) return;
  const target = additionalLanguageForPath(path);
  if (target && builtInRules(target) === rules) return target;
}

export const guidanceLanguages = ["go", "markdown", ...additional.keys()];

export function builtInRules(language: string) {
  if (language === "go" || language === "markdown") return language;
  return additional.get(language)?.rules;
}

export function redundantGenericLanguages(cfg: LanguageOptions) {
  return [...new Set(cfg.genericLanguages)].filter((id) => builtInRules(id));
}

export function languageIds(options?: LanguageOptions) {
  const ids = new Set<string>();
  if (rulesFor("go", options)) ids.add("go");
  if (rulesFor("markdown", options)) ids.add("markdown");
  if (options?.additionalLanguages && options.code !== false) {
    for (const id of additional.keys()) ids.add(id);
    // Do not let an old generic entry bypass the Markdown switch.
    for (const id of options.genericLanguages) {
      if (!builtInRules(id)) ids.add(id);
    }
  }
  return [...ids];
}

export function rulesFor(language: string, options?: LanguageOptions): Rules | undefined {
  if (language === "markdown" ? !options?.markdown : options?.code === false) return;
  return supportedRules(language, options);
}

export function supportedRules(language: string, options?: LanguageOptions): Rules | undefined {
  if (language === "go" || language === "markdown") return language;
  if (!options?.additionalLanguages) return;
  return (
    additional.get(language)?.rules ??
    (options.genericLanguages.includes(language) ? "generic" : undefined)
  );
}

// A model selection never grants permission to send the file to the server.
export function canSelectModel(language: string, cfg: LanguageOptions & Models) {
  return (
    !!builtInRules(language) ||
    Object.hasOwn(cfg.languageModels, language) ||
    (language !== "__proto__" && cfg.genericLanguages.includes(language))
  );
}

export function languageSupportIssue(language: string, cfg: LanguageOptions) {
  if (rulesFor(language, cfg)) return;

  const missing: (keyof LanguageOptions)[] = [];
  if (language === "markdown") missing.push("markdown");
  if (language !== "markdown" && !cfg.code) missing.push("code");
  if (language !== "go" && language !== "markdown") {
    if (!cfg.additionalLanguages) missing.push("additionalLanguages");
    if (!additional.has(language) && !cfg.genericLanguages.includes(language)) {
      missing.push("genericLanguages");
    }
  }

  const hint = missing
    .map((key) =>
      key === "genericLanguages"
        ? "Add " + language + " to openInline.genericLanguages."
        : "Turn on openInline." + key + ".",
    )
    .join(" ");
  const key = missing.length === 1 ? missing[0] : undefined;
  const status = {
    code: "Code off",
    markdown: "Markdown off",
    additionalLanguages: "Additional languages off",
    genericLanguages: "Language not enabled",
  }[missing[0]!];
  return { status, hint, toggle: key === "genericLanguages" ? undefined : key };
}

export function matchesFile(file: string, language: string) {
  if (language === "go") return file.endsWith(".go");
  const suffix = extname(file).toLowerCase();
  if (language === "markdown" || markdownFiles.has(suffix)) {
    return language === "markdown" && markdownFiles.has(suffix);
  }
  const allowed = additional.get(language)?.extensions;
  if (allowed) return allowed.includes(suffix);
  // Generic support still requires a named file type. Never reinterpret Go files.
  return !!suffix && ![".go", ".env", ".pem", ".key", ".p12", ".pfx"].includes(suffix);
}

interface Models {
  model: string;
  markdownModel: string;
  languageModels: Record<string, string>;
}

// Match the editor ID before rules fold JSX, TSX and generic languages together.
export function modelRoute(cfg: Models, language?: string) {
  if (language && Object.hasOwn(cfg.languageModels, language)) {
    return { setting: "languageModels." + language, model: cfg.languageModels[language]! };
  }
  if (language === "markdown" && cfg.markdownModel) {
    return { setting: "markdownModel", model: cfg.markdownModel };
  }
  return { setting: "model", model: cfg.model };
}

// Removing a Markdown override reveals the saved legacy choice, if any.
export function modelFallback(cfg: Models, language: string) {
  if (language === "markdown" && Object.hasOwn(cfg.languageModels, language) && cfg.markdownModel) {
    return { setting: "markdownModel", model: cfg.markdownModel };
  }
  return { setting: "model", model: cfg.model };
}

export function modelFor(cfg: Models, language?: string) {
  return modelRoute(cfg, language).model;
}

export function modelLanguages(cfg: Models) {
  const languages = new Set(Object.keys(cfg.languageModels));
  if (cfg.markdownModel) languages.add("markdown");
  return [...languages];
}

export function languagesWithoutModel(cfg: Models & LanguageOptions) {
  return languageIds(cfg).filter((language) => !modelFor(cfg, language));
}

export function activeRoutes(cfg: Models & LanguageOptions) {
  const routes = new Map<string, string>();
  for (const language of languageIds(cfg)) {
    const { setting, model } = modelRoute(cfg, language);
    if (model) routes.set(setting, model);
  }
  return routes;
}
