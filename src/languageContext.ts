import { basename } from "node:path";
import { excerptLimit } from "./goContext";
import { builtInRules, type Rules } from "./languages";
import { special, type Snippet } from "./fim";
import { rustTokens } from "./rust";
import { javaTokens, jsTokens, pythonTokens } from "./syntax";

// A provider can resolve both a receiver and the target of a call with
// incomplete arguments. Don't search unrelated capitalized words on the line.
export function languageAnchor(left: string, language: string) {
  const rules = builtInRules(language);
  if (!rules || rules === "go" || rules === "markdown") return;
  const line = left.slice(left.lastIndexOf("\n") + 1);
  const match =
    /(?<![\p{L}\p{N}_$])([\p{L}_$][\p{L}\p{N}_$]*)(?:(?:\??\.|::)([\p{L}\p{N}_$]*)|\([ \t]*)$/u.exec(
      line,
    );
  if (!match || /^(?:if|for|while|switch|catch|return|match|super|this)$/.test(match[1]!)) return;

  const index = left.length - line.length + match.index;
  const tokens = rules === "python" ? pythonTokens : rules === "java" ? javaTokens : jsTokens;
  for (const token of left.matchAll(tokens)) {
    if (token.index < index && token.index + token[0].length > index) return;
  }
  return { index, member: match[2] };
}

const typeHeader =
  /^(?:(?:public|private|protected|export|default|abstract|final|static|pub|sealed|declare)\s+)*(?:class|interface|struct|record|trait|enum|impl)\s+[\w$]+/;
const pythonMethod = /^(?:async\s+)?def\s+(\w+)\s*\(/;
const rustMethod = /^(?:pub(?:\(\w+\))?\s+)?(?:async\s+)?fn\s+(\w+)\s*[(<]/;
const method = /(?:^|\s)([\w$]+)\s*(?:<[^(){};]+>)?\s*\(/;
const field = /(?:^|\s)([\w$]+)\??\s*(?::|;|,|$)/;

function declaration(line: string, rules: Rules) {
  if (line.length > 512) return;
  const code = line.trim();
  if (
    !/^[\w$]/.test(code) ||
    /^(?:return|throw|if|for|while|switch|catch|new|import|package|use)\b/.test(code)
  )
    return;

  // Keep a single declaration, never copy the body on the same line.
  const python = rules === "python";
  if (rules === "javascript" || rules === "typescript") {
    const arrow =
      /^(?:export\s+)?const\s+([\w$]+)\s*=\s*(?:async\s+)?\([\w$, :?.\[\]<>]*\)\s*=>/.exec(code);
    if (arrow) return { text: arrow[0], name: arrow[1] };
  }
  const end = python ? code.indexOf(":", code.indexOf(")") + 1) : code.search(/[;{]/);
  if (python && end < 0) return;
  const header = (end < 0 ? code : code.slice(0, end)).trimEnd();
  if (!header || /["'=\x60#\\]|\/\/|\/\*|\*\/|[{};]/.test(header) || special.test(header)) return;

  if (typeHeader.test(header)) return { text: header, type: true };
  const signature = python ? pythonMethod : rules === "rust" ? rustMethod : method;
  const name = signature.exec(header)?.[1];
  if (name && header.includes(")")) {
    return { text: header, name };
  }

  if (python || header.includes("(")) return;
  const property = field.exec(header)?.[1];
  if (property && (header.includes(":") || (rules === "java" && code.endsWith(";")))) {
    return { text: header, name: property };
  }
}

// Stop scanning before multiline content can be mistaken for a declaration.
// A provider may point at a type with a comment starting on its opening line.
const multilineStart = /\/\*|"""|'{3}|\x60/;

function braceChange(row: string, rules: Rules) {
  if (rules === "python") return 0;
  let change = 0;
  const tokens =
    rules === "rust" ? rustTokens(row) : row.matchAll(rules === "java" ? javaTokens : jsTokens);
  for (const [token] of tokens) {
    if (token === "{") change++;
    if (token === "}") change--;
  }
  return change;
}

// Only inspect the provider's declaration and a bounded region below a type.
// Prefer members matching the typed prefix, then imports used by those signatures.
export function languageSource(
  path: string,
  source: string,
  line: number,
  language: string,
  member: string | undefined,
  budget: number,
): Snippet | undefined {
  const rules = builtInRules(language);
  if (!rules || rules === "go" || rules === "markdown" || !Number.isInteger(line) || line < 0)
    return;
  const lines = source.split(/\r?\n/);
  const origin = lines[line];
  if (!origin) return;
  const head = declaration(origin, rules);
  let remaining = Math.min(excerptLimit, budget);
  if (!head || Buffer.byteLength(head.text) > remaining) return;

  const selected = [head.text];
  remaining -= Buffer.byteLength(head.text);
  const add = (entry: string) => {
    const cost = Buffer.byteLength(entry) + 1;
    if (cost > remaining || selected.includes(entry)) return;
    selected.push(entry);
    remaining -= cost;
  };

  if (head.type && member !== undefined && !origin.includes("}") && !multilineStart.test(origin)) {
    const base = origin.search(/\S/);
    let indent: number | undefined;
    const struct = rules === "rust" && /\bstruct\s+(\w+)/.exec(head.text)?.[1];
    let inImpl = false;
    let nesting = 0;
    for (let i = line + 1; i < Math.min(lines.length, line + 65) && selected.length < 7; i++) {
      const row = lines[i]!;
      const depth = row.search(/\S/);
      if (depth < 0) continue;
      if (struct && !inImpl && depth === base && row.trim() === "}") {
        // A simple impl for the same type often follows the struct.
        while (i < line + 64 && lines[i + 1]?.trim() === "") i++;
        const target = /^impl\s+(\w+)\s*\{/.exec(lines[i + 1]?.trim() ?? "");
        if (target?.[1] !== struct) break;
        i++;
        inImpl = true;
        indent = undefined;
        continue;
      }
      if (depth <= base || row.length > 512 || multilineStart.test(row)) break;

      // Indentation alone cannot distinguish an unindented method body from
      // a sibling declaration. Ignore braces in quoted text and comments.
      const nested = nesting > 0;
      nesting += braceChange(row, rules);
      if (nesting < 0) break;
      if (nested) continue;

      indent ??= depth;
      if (depth !== indent) continue;
      const item = declaration(row, rules);
      if (item?.name?.startsWith(member)) add("  " + item.text);
    }
  }

  const identifiers = new Set(selected.join(" ").match(/[\w$]+/g));
  const imports: string[] = [];
  for (const row of lines.slice(0, Math.min(line, 80))) {
    if (row.length > 200 || imports.length >= 3) continue;
    const imported =
      /^(?:import [\w.]+\.|from [\w.]+ import |use [\w:]+::)(\w+);?$/.exec(row) ??
      /^import (?:\{\s*)?([\w$]+)(?:\s*\})? from ["'][\w./@-]+["'];?$/.exec(row);
    if (!imported || !identifiers.has(imported[1]!)) continue;
    const cost = Buffer.byteLength(row) + 1;
    if (cost <= remaining) {
      imports.push(row);
      remaining -= cost;
    }
  }
  return { name: basename(path), text: [...imports, ...selected].join("\n") };
}
