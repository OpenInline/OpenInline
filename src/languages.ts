import { extname } from "node:path";

export interface LanguageOptions {
  code: boolean;
  markdown: boolean;
  additionalLanguages: boolean;
  genericLanguages: string[];
}
export type Rules = "go" | "markdown" | "generic" | "python" | "java" | "javascript" | "typescript";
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
const extensions = new Map<string, string[]>([
  ["typescript", [".ts", ".cts", ".mts"]],
  ["typescriptreact", [".tsx"]],
  ["javascript", [".js", ".mjs", ".cjs"]],
  ["javascriptreact", [".jsx"]],
  ["python", [".py", ".pyi", ".pyw"]],
  ["java", [".java"]],
]);

export function languageIds(options?: LanguageOptions) {
  const ids = new Set<string>();
  if (options?.code !== false) ids.add("go");
  if (options?.markdown) ids.add("markdown");
  if (options?.code !== false && options?.additionalLanguages) {
    for (const language of extensions.keys()) ids.add(language);
    for (const id of options.genericLanguages) {
      if (id !== "markdown") ids.add(id);
    }
  }
  return [...ids];
}

export function rulesFor(language: string, options?: LanguageOptions): Rules | undefined {
  if (language === "markdown" ? !options?.markdown : options?.code === false) return;
  return supportedRules(language, options);
}

// Keep quick settings accessible even when suggestions for this editor are off.
export function supportedRules(language: string, options?: LanguageOptions): Rules | undefined {
  if (language === "go" || language === "markdown") return language;
  if (!options?.additionalLanguages) return;
  switch (language) {
    case "javascriptreact":
      return "javascript";
    case "typescriptreact":
      return "typescript";
    case "typescript":
    case "javascript":
    case "python":
    case "java":
      return language;
    default:
      return options.genericLanguages.includes(language) ? "generic" : undefined;
  }
}

export function matchesFile(file: string, language: string) {
  if (language === "go") return file.endsWith(".go");
  const suffix = extname(file).toLowerCase();
  if (language === "markdown" || markdownFiles.has(suffix))
    return language === "markdown" && markdownFiles.has(suffix);
  const allowed = extensions.get(language);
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

export function activeRoutes(cfg: Models & LanguageOptions) {
  const routes = new Map<string, string>();
  for (const language of languageIds(cfg)) {
    const { setting, model } = modelRoute(cfg, language);
    routes.set(setting, model);
  }
  return routes;
}
