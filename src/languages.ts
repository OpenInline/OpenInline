import { extname } from "node:path";

export interface LanguageOptions {
  additionalLanguages: boolean;
  genericLanguages: string[];
}
export type Rules = "go" | "generic" | "python" | "java" | "javascript" | "typescript";
const extensions = new Map<string, string[]>([
  ["typescript", [".ts", ".cts", ".mts"]],
  ["typescriptreact", [".tsx"]],
  ["javascript", [".js", ".mjs", ".cjs"]],
  ["javascriptreact", [".jsx"]],
  ["python", [".py", ".pyi", ".pyw"]],
  ["java", [".java"]],
]);

export function languageIds(options?: LanguageOptions) {
  return options?.additionalLanguages
    ? [...new Set(["go", ...extensions.keys(), ...options.genericLanguages])]
    : ["go"];
}

export function rulesFor(language: string, options?: LanguageOptions): Rules | undefined {
  if (language === "go") return "go";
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
  const allowed = extensions.get(language);
  if (allowed) return allowed.includes(suffix);
  // Generic support still requires a named file type. Never reinterpret Go files.
  return !!suffix && ![".go", ".env", ".pem", ".key", ".p12", ".pfx"].includes(suffix);
}
