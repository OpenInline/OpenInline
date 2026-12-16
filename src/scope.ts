import { realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, relative, sep } from "node:path";
import { matchesFile } from "./languages";
import { maskGoLiterals } from "./fim";
import {
  excerptLimit,
  maxMethods,
  maxSignatureBytes,
  methodScanUnits,
  withRelatedTypes,
  type SelectorHint,
} from "./goContext";

export const maxFileBytes = 512 * 1024;
const dependencyDirectories = new Set(["node_modules", "venv", "__pycache__"]);

export function inside(root: string, file: string, language = "go"): boolean {
  const local = relative(root, file);
  if (!local || isAbsolute(local) || !matchesFile(local, language)) return false;

  const parts = local.split(sep);
  if (parts.some((part) => part.startsWith(".") || part === "vendor")) return false;
  if (language === "go") return true;
  if (language === "rust" && parts.some((part) => part.toLowerCase() === "target")) return false;

  return !parts.some((part) => dependencyDirectories.has(part.toLowerCase()));
}

export async function permitted(root: string, file: string, language = "go") {
  if (!inside(root, file, language)) return false;

  try {
    const [workspace, target] = await Promise.all([realpath(root), realpath(file)]);
    // Reject aliases to avoid bypassing file exclusions.
    if (
      !inside(workspace, target, language) ||
      relative(root, file) !== relative(workspace, target)
    ) {
      return false;
    }

    const info = await stat(target);
    return info.isFile() && info.size <= maxFileBytes;
  } catch {
    return false;
  }
}

// Only supplement an existing type excerpt. Match ordinary gofmt-style getters
// with a simple return type, without sending method bodies or opening more files.
function withGetters(declaration: string, source: string) {
  const type = /^type ([\p{L}_][\p{L}\p{N}_]*) struct\b/u.exec(declaration)?.[1];
  if (!type) return declaration;

  const code = maskGoLiterals(source.slice(0, methodScanUnits));
  const receiver = /^func \((?:[\p{L}_][\p{L}\p{N}_]* )?\*?([\p{L}_][\p{L}\p{N}_]*)\) /gmu;
  const getter = /^\p{Lu}[\p{L}\p{N}_]*\(\) (?:\[\])?\*?[\p{L}_][\p{L}\p{N}_.]* \{/u;
  let remaining = Math.min(maxSignatureBytes, excerptLimit - Buffer.byteLength(declaration));
  const lines = [declaration];

  for (const match of code.matchAll(receiver)) {
    if (match[1] !== type) continue;
    const method = getter.exec(code.slice(match.index + match[0].length));
    if (!method) continue;

    const signature = match[0] + method[0].slice(0, -2);
    const bytes = Buffer.byteLength(signature) + 1;
    if (bytes > remaining) continue;
    lines.push(signature);
    remaining -= bytes;
    if (lines.length === 1 + maxMethods) break;
  }
  return lines.join("\n");
}

export function relatedSource(
  path: string,
  source: string,
  line: number,
  includeMethods = false,
  hint?: SelectorHint,
  budget = excerptLimit,
) {
  const lines = source.split(/\r?\n/);
  if (line < 0 || line >= lines.length) return;

  // Small Go files often contain both the type and its methods.
  if (Buffer.byteLength(source) <= Math.min(2048, budget))
    return { name: basename(path), text: source };

  let start = line;
  while (start > 0 && line - start < 20 && !/^(?:type|func|var|const)\s/.test(lines[start]!)) {
    start--;
  }

  let end = line + 1;
  while (end < lines.length && end - start < 80 && !/^\S/.test(lines[end]!)) end++;
  if (lines[end]?.startsWith("}")) end++;

  const text = lines.slice(start, end).join("\n");
  if (Buffer.byteLength(text) > Math.min(excerptLimit, budget)) return;
  // Keep the declaration even when the optional methods exceed a tighter budget.
  const expanded = hint
    ? withRelatedTypes(text, source, hint)
    : includeMethods
      ? withGetters(text, source)
      : text;
  return { name: basename(path), text: Buffer.byteLength(expanded) <= budget ? expanded : text };
}

// Start only at identifier boundaries. Trying every suffix of a long
// identifier makes a failed match quadratic in the length of the line.
export function receiverAtEnd(left: string) {
  if (!left.includes(".")) return null;
  return /(?<![\p{L}\p{N}_])([\p{L}_][\p{L}\p{N}_]*)\.[\p{L}\p{N}_]*$/u.exec(left);
}

/** Receiver and its explicit type are useful even in an incomplete selector. */
export function anchors(left: string, selector = receiverAtEnd(left)): number[] {
  const result: number[] = [];
  if (selector) {
    result.push(selector.index);
    // The receiver is already restricted to identifier characters. Use the
    // same boundary here so Unicode names cannot match an ASCII suffix.
    const typed = new RegExp(
      "(?<![\\p{L}\\p{N}_])" + selector[1] + "\\s+\\*?(\\p{Lu}[\\p{L}\\p{N}_]*)",
      "gu",
    );
    const declaration = [...left.matchAll(typed)].at(-1);
    if (declaration) {
      result.push(declaration.index + declaration[0].length - declaration[1]!.length);
    }
  }

  const line = left.slice(left.lastIndexOf("\n") + 1);
  const exported = /(?<![\p{L}\p{N}_])\p{Lu}[\p{L}\p{N}_]*/gu;
  for (const match of [...line.matchAll(exported)].reverse()) {
    if (result.length === 2) break;
    result.push(left.length - line.length + match.index!);
  }
  return [...new Set(result)];
}
