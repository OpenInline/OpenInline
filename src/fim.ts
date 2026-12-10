export type Template = "qwen" | "starcoder";
export type Preset = "compact" | "responsive" | "balanced" | "extended";
export interface Gap {
  left: string;
  right: string;
}
export interface Snippet {
  name: string;
  text: string;
}

const limits = {
  compact: [2048, 512],
  responsive: [3072, 1024],
  balanced: [4096, 1024],
  extended: [8192, 2048],
} as const;

export function windowFor(gap: Gap, preset: Preset): Gap {
  // At a new statement the model must infer intent from surrounding code.
  // Inside an expression the local syntax already constrains the next token.
  const line = gap.left.slice(gap.left.lastIndexOf("\n") + 1);
  const starting = /^[ \t]*[\p{L}_\p{N}]*$/u.test(line);
  const [prefix, suffix] = limits[preset === "responsive" && starting ? "balanced" : preset];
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
function balance(source: string, open: string, close: string) {
  let depth = 0;
  const tokens =
    /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|`[^`]*(?:`|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|[{}()\[\]]/g;
  for (const [token] of source.matchAll(tokens)) {
    if (token === open) depth++;
    if (token === close) depth--;
  }
  return depth;
}

export const braceDepth = (source: string) => balance(source, "{", "}");

const delimiters = new Map([
  [")", "("],
  ["]", "["],
  ["}", "{"],
]);

function repeatsTail(text: string, tail: string): boolean {
  if (!tail.trim() || !text.endsWith(tail)) return false;
  const close = tail.trim();
  const open = delimiters.get(close);
  // In f(g(1)|) the closing parenthesis belongs to g. Only trim a
  // delimiter that closes something outside the generated text.
  return !open || balance(text, open, close) < 0;
}

const special = /<\|(?:fim_\w+|file_sep|endoftext|im_end)\|>|<fim_\w+>|<\/s>/;
export function finish(gap: Gap, raw: string): string {
  let text = raw.split(special, 1)[0]!.replace(/\r\n/g, "\n");
  if (gap.right.trim()) text = text.split(/(?<=\n})\n+func\s/, 1)[0]!;
  const indent = indentation(gap.left);
  text = text.trimEnd();
  if (text.startsWith(indent)) text = text.slice(indent.length);
  // A closing brace may belong to a generated block even if the next line
  // in the file also starts with a brace. Keep it when the file needs both.
  const right = gap.right.replace(/\r\n/g, "\n");
  const lineEnd = right.indexOf("\n");
  const tail = lineEnd < 0 ? right : right.slice(0, lineEnd);
  if (repeatsTail(text, tail)) text = text.slice(0, -tail.length).trimEnd();
  const next = right.match(/^\n+([^\n]+)/)?.[1];
  if (next?.trim()) {
    const repeated = "\n" + next;
    const overlap = text.endsWith(repeated)
      ? text.length - repeated.length
      : text.indexOf(repeated + "\n");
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
  // A second top-level declaration is outside the current function gap.
  if (/\n}\n+func\s/.test(text) && gap.right.trim()) return true;
  // Wait for an unambiguous repeated line before ending a stream early.
  const first = gap.right.match(/^\n+([^\n]{6,})/)?.[1];
  if (first && text.includes("\n" + first + "\n")) return true;
  return !gap.right.trim() && /\n}\s*$/.test(text) && braceDepth(gap.left + text) === 0;
}
