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

export function modelFor(cfg: { model: string; markdownModel: string }, rules?: Rules) {
  return rules === "markdown" && cfg.markdownModel ? cfg.markdownModel : cfg.model;
}
