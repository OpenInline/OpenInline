export type Template = "qwen" | "starcoder";
export type Preset = "compact" | "balanced" | "extended";
export interface Gap {
  left: string;
  right: string;
}
export interface Snippet {
  name: string;
  text: string;
}

const limits = { compact: [2048, 512], balanced: [4096, 1024], extended: [8192, 2048] } as const;

export function windowFor(gap: Gap, preset: Preset): Gap {
  const [prefix, suffix] = limits[preset];
  return {
    left: gap.left.slice(-prefix).replace(/^[\uDC00-\uDFFF]/, ""),
    right: gap.right.slice(0, suffix).replace(/[\uD800-\uDBFF]$/, ""),
  };
}

// On an otherwise empty line let the model predict indentation, then consume
// the indentation already present in the buffer exactly once.
function indentation(left: string) {
  return /(?:^|\n)([\t ]+)$/.exec(left)?.[1] ?? "";
}

export function promptFor(gap: Gap, template: Template, snippets: Snippet[], file: string) {
  const indent = indentation(gap.left);
  const prefix = gap.left.slice(0, gap.left.length - indent.length);
  const suffix = gap.right && gap.right.length < 1024 ? gap.right + "\n" : gap.right;
  const name = (s: string) => s.replace(/[^\w.-]/g, "_");
  const context = snippets.length
    ? snippets.map((s) => `<|file_sep|>${name(s.name)}\n${s.text}\n`).join("") +
      `<|file_sep|>${name(file)}\n`
    : "";
  if (template === "starcoder") {
    const comments = snippets.map((s) => s.text.replace(/^/gm, "// ") + "\n").join("");
    return `<fim_prefix>${comments}${prefix}<fim_suffix>${suffix}<fim_middle>`;
  }
  return `${context}<|fim_prefix|>${prefix}<|fim_suffix|>${suffix}<|fim_middle|>`;
}

// Ignore braces inside Go comments, raw strings, interpreted strings and runes.
export function braceDepth(source: string) {
  let depth = 0;
  const tokens =
    /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|`[^`]*(?:`|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|[{}]/g;
  for (const [token] of source.matchAll(tokens)) {
    if (token === "{") depth++;
    if (token === "}") depth--;
  }
  return depth;
}

const special = /<\|(?:fim_\w+|file_sep|endoftext|im_end)\|>|<fim_\w+>|<\/s>/;
export function finish(gap: Gap, raw: string): string {
  let text = raw.split(special, 1)[0]!.replace(/\r\n/g, "\n").trimEnd();
  const indent = indentation(gap.left);
  if (text.startsWith(indent)) text = text.slice(indent.length);
  // A closing brace may belong to a generated block even if the next line
  // in the file also starts with a brace. Keep it when the file needs both.
  const right = gap.right.replace(/\r\n/g, "\n");
  const lineEnd = right.indexOf("\n");
  const tail = lineEnd < 0 ? right : right.slice(0, lineEnd);
  if (
    tail.trim() &&
    text.endsWith(tail) &&
    !(tail.trim() === ")" && gap.left.endsWith("(") && text.includes("(") && !text.endsWith("))"))
  )
    text = text.slice(0, -tail.length).trimEnd();
  const next = right.match(/^\n+([^\n]+)/)?.[1];
  if (next?.trim()) {
    const overlap = text.indexOf("\n" + next);
    if (
      overlap >= 0 &&
      (next.trim().length > 2 || braceDepth(gap.left + text.slice(0, overlap) + right) === 0)
    ) {
      text = text.slice(0, overlap).trimEnd();
    }
  }
  return text.trim() ? text : "";
}

export function boundary(gap: Gap, text: string) {
  if (special.test(text) || text.length > 4096) return true;
  // Wait for an unambiguous repeated line before ending a stream early.
  const first = gap.right.match(/^\n+([^\n]{6,})/)?.[1];
  if (first && text.includes("\n" + first + "\n")) return true;
  return !gap.right.trim() && /\n}\s*$/.test(text) && braceDepth(gap.left + text) === 0;
}
