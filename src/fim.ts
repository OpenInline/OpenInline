import { goTokens, outerDelimiter, tailOverlap, trimClosingSyntax } from "./syntax";
import { boundedOutput } from "./output";
import { adjacentContext, guardAdjacent } from "./adjacent";
import type { Rules } from "./languages";
import { scanFence, type Fence } from "./markdown";
export { special } from "./output";

export type Template = "qwen" | "starcoder" | "custom";
export type Multiline = "auto" | "adaptive" | "singleLine" | "multiline";
export type Preset = "compact" | "responsive" | "balanced" | "extended";

export interface Gap {
  left: string;
  right: string;
  // Local stopping state only. Never carry discarded source into the prompt.
  goMultiline?: boolean;
  markdownFence?: Fence | null;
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

export function windowFor(
  gap: Gap,
  preset: Preset,
  prefixCharacters = 0,
  suffixCharacters = 0,
  currentLine?: string,
  rules: Rules = "go",
): Gap {
  // At a new statement the model must infer intent from surrounding code.
  // Inside an expression the local syntax already constrains the next token.
  const line = currentLine ?? gap.left.slice(gap.left.lastIndexOf("\n") + 1);
  const starting = /^[ \t]*[\p{L}_\p{N}]*$/u.test(line);
  const [prefix, suffix] = limits[preset === "responsive" && starting ? "balanced" : preset];
  const window: Gap = {
    left: gap.left.slice(-(prefixCharacters || prefix)).replace(/^[\uDC00-\uDFFF]/, ""),
    right: gap.right.slice(0, suffixCharacters || suffix).replace(/[\uD800-\uDBFF]$/, ""),
  };
  // A window can start inside a struct tag. Its closing backtick would then
  // look like an opening delimiter if we scanned only the transmitted text.
  if (
    rules === "go" &&
    window.left.length < gap.left.length &&
    (gap.left.includes("`") || gap.left.includes("/*"))
  ) {
    window.goMultiline = inGoMultilineToken(gap.left);
  }
  if (rules === "markdown") {
    window.markdownFence =
      gap.markdownFence === undefined ? scanFence(gap.left) : gap.markdownFence;
  }
  return window;
}

// On an otherwise empty line let the model predict indentation, then consume
// the indentation already present in the buffer exactly once.
function indentation(left: string) {
  return /(?:^|\n)([\t ]+)$/.exec(left)?.[1] ?? "";
}

export function promptFor(
  gap: Gap,
  template: Template,
  snippets: Snippet[],
  file: string,
  custom = "",
) {
  const indent = indentation(gap.left);
  const prefix = gap.left.slice(0, gap.left.length - indent.length);
  const suffix = gap.right && gap.right.length < 1024 ? gap.right + "\n" : gap.right;

  if (template !== "qwen") {
    const comments = snippets.map((snippet) => snippet.text.replace(/^/gm, "// ") + "\n").join("");
    if (template === "custom") {
      validateTemplate(custom);
      const values: Record<string, string> = { prefix, suffix, context: comments };
      return custom.replace(/\{\{(prefix|suffix|context)\}\}/g, (_, name: string) => values[name]!);
    }
    return `<fim_prefix>${comments}${prefix}<fim_suffix>${suffix}<fim_middle>`;
  }

  const safeName = (name: string) => name.replace(/[^\w.-]/g, "_");
  const context = snippets.length
    ? snippets.map(({ name, text }) => `<|file_sep|>${safeName(name)}\n${text}\n`).join("") +
      `<|file_sep|>${safeName(file)}\n`
    : "";
  return `${context}<|fim_prefix|>${prefix}<|fim_suffix|>${suffix}<|fim_middle|>`;
}

// Ignore braces inside Go comments, raw strings, interpreted strings and runes.
function balance(source: string, open: string, close: string) {
  let depth = 0;

  for (const [token] of source.matchAll(goTokens)) {
    if (token === open) depth++;
    if (token === close) depth--;
  }
  return depth;
}

export const braceDepth = (source: string) => balance(source, "{", "}");

// Keep source offsets and line breaks while hiding comments and literals.
export function maskGoLiterals(source: string) {
  return source.replace(goTokens, (token) => {
    if (token.length === 1) return token;
    const fill = token.startsWith("/") ? " " : "x";
    return token.replace(/[^\r\n]/g, fill);
  });
}

// Inline alternatives must be literal prefixes of the actual insertion.
export function firstGoGuard(gap: Gap, text: string): string | undefined {
  if (!text.includes("}") || !/^[ \t]*(?:\r?\n|$)/.test(gap.right)) return;
  const line = gap.left.slice(gap.left.lastIndexOf("\n") + 1);
  const source = line + text;
  if (!/^\s*(?:if\b|\/\/|\/\*)/.test(source)) return;

  // A line that looks like Go can also be inside a multiline comment or a
  // raw string started on an earlier line of the document.
  const preceding = gap.left.slice(0, gap.left.length - line.length);
  const context = preceding.includes("/*") || preceding.includes("`") ? preceding : "";
  const code = maskGoLiterals(context + source).slice(context.length);

  // The tested shape is an early exit. A nested body, else chain or a
  // composite literal in the condition should keep the original offer.
  const header =
    /^\s*if(?![\p{L}\p{N}_])([^{}]+)\{\s*(?:return|continue|break)(?![\p{L}\p{N}_])/u.exec(code);
  if (!header || /\bfunc\b/.test(header[1]!)) return;
  let depth = 1;
  for (let i = header[0].length; i < code.length; i++) {
    if (code[i] === "{") depth++;
    if (code[i] !== "}") continue;
    depth--;
    if (depth !== 0) continue;

    const rest = source.slice(i + 1);
    const endOfLine = /^[ \t]*(?:\/\/[^\r\n]*)?(?=\r?\n)/.exec(rest);
    if (!endOfLine) return;
    const end = i + 1 + endOfLine[0].trimEnd().length;
    const next = code.slice(end).trimStart();
    if (!next || /^else\b|^[})\],.;]/.test(next) || end <= line.length) return;
    return text.slice(0, end - line.length);
  }
}

export function endsWithGoBlock(left: string) {
  const source = left.trimEnd();
  if (!/(?:^|\n)[ \t]*}$/.test(source)) return false;
  for (const token of source.matchAll(goTokens)) {
    if (token.index === source.length - 1) return token[0] === "}";
  }
  return false;
}

export type StopReason =
  | "marker"
  | "line"
  | "block"
  | "sentence"
  | "repetition"
  | "suffix"
  | "limit"
  | "server"
  | "filter";

// Inspect the first complete Go block even if a server batches subsequent
// declarations in the same event. Ignore delimiters inside comments and literals.
function topLevelEnd(left: string, text: string) {
  if (!text.includes("\n}") && !(left.endsWith("\n") && text.startsWith("}"))) return;
  const source = left + text;
  let depth = 0;
  for (const token of source.matchAll(goTokens)) {
    if (token[0] === "{") depth++;
    if (token[0] !== "}") continue;
    depth--;

    if (depth === 0 && token.index >= left.length && source[token.index - 1] === "\n") {
      return token.index + 1 - left.length;
    }
  }
}

// Scan the fixed prefix once per stream. A closed struct tag or a backtick
// inside a comment says nothing about whether the cursor is in a raw string.
function inGoMultilineToken(left: string) {
  if (!left.includes("`") && !left.includes("/*")) return false;
  for (const match of left.matchAll(goTokens)) {
    const token = match[0];
    if (match.index + token.length !== left.length) continue;
    if (token.startsWith("`")) return token.length === 1 || !token.endsWith("`");
    if (token.startsWith("/*")) return token.length < 4 || !token.endsWith("*/");
  }
  return false;
}

// In the middle of an expression, favor one complete line. A fresh line,
// an open construct or an empty suffix can legitimately need several lines.
function completeLine(left: string, first: string) {
  const prefix = left.slice(left.lastIndexOf("\n") + 1);
  if (!prefix.trim() || !first.trim()) return false;
  const line = (prefix + first).trimEnd();
  if (/[,({[.:=;&|+*\-\/%^<>!]$/.test(line)) return false;
  if (first.includes("`") || line.includes("/*")) return false;
  if (/^\s*(?:if|else|for|switch|select|func|case|type|const|var)\b/.test(line)) return false;
  return balance(line, "(", ")") <= 0 && balance(line, "[", "]") <= 0 && braceDepth(line) <= 0;
}

// At a fresh statement a model may copy the preceding control block, including
// its comment, several times. Match complete lines against the adjacent source.
function previousBlockEnd(left: string, text: string) {
  if (!text.includes("}") || !/\n[ \t]*$/.test(left)) return;
  const body = text.trimStart();
  if (!/^(?:\/\/[^\n]*\n[ \t]*)*(?:if|for|switch|select)\b[^\n]*\{[ \t]*\n/.test(body)) return;
  const previous = left.trimEnd().replace(/\r\n?/g, "\n");
  if (!previous.endsWith("}")) return;
  for (const close of body.matchAll(/^[ \t]*}[ \t]*(?=\n|$)/gm)) {
    const end = close.index + close[0].length;
    const block = body.slice(0, end).trimEnd();
    if (!previous.endsWith(block)) continue;
    const start = previous.length - block.length;
    if (
      /^[ \t]*$/.test(previous.slice(previous.lastIndexOf("\n", start - 1) + 1, start)) &&
      braceDepth(block) === 0
    ) {
      return text.length - body.length + end;
    }
  }
}

// A comment or opening line alone cannot identify a copied statement. Compare
// through the first complete block, allowing a later delta to add "} else {".
function goSuffixStatement(right: string) {
  const next = right.trimStart();
  const block = next.replace(/^(?:(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)\s*)+/, "");
  const header = block.split("\n", 1)[0]!;
  let length = next.length - block.length + header.length;
  if (braceDepth(header) > 0) {
    let depth = 0;
    for (const token of block.matchAll(goTokens)) {
      if (token[0] === "{") depth++;
      if (token[0] !== "}") continue;
      depth--;

      if (depth === 0 && !/^[ \t]*else\b/.test(block.slice(token.index + 1))) {
        length = next.length - block.length + token.index + 1;
        break;
      }
    }
    // The suffix window may end before the closing brace. A shared header
    // alone isn't enough to suppress a different body outside that window.
    if (depth > 0) return { text: next, complete: false };
  }
  return { text: next.slice(0, length).trimEnd(), complete: true };
}

function endsBeforeTail(first: string, left: string, tail: string) {
  if (tailOverlap(first, tail, left)) return true;
  // A complete nested call can end just before the editor's closing delimiters.
  return (
    /^[)\]]+$/.test(tail.trim()) &&
    /[)\]]$/.test(first) &&
    balance(first, "(", ")") === 0 &&
    balance(first, "[", "]") === 0 &&
    braceDepth(first) === 0
  );
}

export function codeContext(gap: Gap, go = true) {
  const right = gap.right.replace(/\r\n?/g, "\n");
  const tail = right.split("\n", 1)[0]!;
  const next = right.match(/^(?:[ \t]*\n)+([^\n]+)/)?.[1]?.trimEnd();
  const inMultiline = go
    ? (gap.goMultiline ?? inGoMultilineToken(gap.left))
    : gap.left.includes("`");
  let statement: ReturnType<typeof goSuffixStatement> | undefined;

  return {
    right,
    tail,
    next,
    indent: indentation(gap.left),
    adjacent: adjacentContext(gap),
    inMultiline,
    // Parse a possible copied statement only on a matching line, then
    // reuse it across deltas. The right side stays fixed during generation.
    matchGoSuffix(candidate: string) {
      statement ??= goSuffixStatement(right);
      if (statement.complete && candidate.startsWith(statement.text + "\n")) return "copy";
      if (statement.text.startsWith(candidate.trimEnd())) return "pending";
    },
  };
}

// Keep a call's existing arguments when completing the selector. A
// returned receiver like Factory().Lookup must be allowed to keep growing.
function goSelector(text: string) {
  const line = text.trimEnd();
  if (!line.endsWith(")")) return;
  let depth = 0;
  let receiverEnd = 0;
  let nameEnd = 0;
  for (const match of line.matchAll(goTokens)) {
    if (match[0] === "(") {
      if (depth === 0) {
        const name = line.slice(receiverEnd, match.index).trimEnd();
        if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(name)) return;
        nameEnd = receiverEnd + name.length;
      }
      depth++;
    }
    if (match[0] !== ")") continue;
    depth--;
    if (depth < 0) return;
    if (depth) continue;
    if (match.index === line.length - 1) return line.slice(0, nameEnd);
    if (line[match.index + 1] !== ".") return;
    receiverEnd = match.index + 2;
  }
}

export function processGo(
  gap: Gap,
  raw: string,
  mode: Multiline = "auto",
  context = codeContext(gap),
) {
  const { right, tail, indent, inMultiline } = context;
  let { text, reason } = boundedOutput(raw);
  text = text.replace(/\r\n?/g, "\n");
  const before = context.adjacent.before;
  if (
    !inMultiline &&
    before.endsWith(".") &&
    /^\s*\(\s*[^)\s]/.test(tail) &&
    maskGoLiterals(before).endsWith(".")
  ) {
    const newline = text.indexOf("\n");
    const selector = goSelector(newline < 0 ? text : text.slice(0, newline));
    if (selector) {
      text = selector;
      if (newline >= 0) reason = "suffix";
    }
  }

  if (
    mode !== "singleLine" &&
    !inMultiline &&
    /[,(]\s*$/.test(before) &&
    /^\s*\)/.test(tail) &&
    /^\s*func\s*\(/.test(text)
  ) {
    const end = outerDelimiter(text, ")", goTokens);
    if (end !== undefined) {
      text = text.slice(0, end);
      reason = "suffix";
    }
  }

  const newline = text.indexOf("\n");
  if (mode === "adaptive") {
    mode =
      newline >= 0 &&
      !inMultiline &&
      !tail.trim() &&
      right.trim() &&
      completeLine(gap.left, text.slice(0, newline))
        ? "singleLine"
        : "auto";
  }
  if (newline >= 0 && mode === "singleLine") {
    text = text.slice(0, newline);
    reason = "line";
  } else if (
    newline >= 0 &&
    tail.trim() &&
    endsBeforeTail(text.slice(0, newline).trimEnd(), gap.left, tail)
  ) {
    text = text.slice(0, newline);
    reason = "suffix";
  }
  if (newline >= 0 && !tail.trim()) {
    const copied = previousBlockEnd(gap.left, text);
    if (copied !== undefined) {
      // A later delta can still turn the closing brace into "} else {".
      const complete = text[copied] === "\n" || !!reason;
      return { text: "", stop: complete, reason: "repetition" as const };
    }
  }
  if (mode === "auto" && !inMultiline && !right.trim()) {
    const end = topLevelEnd(gap.left, text);
    if (end !== undefined) {
      text = text.slice(0, end);
      reason = "block";
    }
  }
  if (!inMultiline && right.trim() && text.includes("\nfunc")) {
    const declaration = maskGoLiterals(text).search(/(?<=\n})\n+func\s/);
    if (declaration >= 0) {
      text = text.slice(0, declaration);
      reason = "block";
    }
  }
  if (text.startsWith(indent)) text = text.slice(indent.length);

  return trimGoSuffix(gap, text, reason, context);
}

function trimGoSuffix(
  gap: Gap,
  text: string,
  reason: StopReason | undefined,
  context: ReturnType<typeof codeContext>,
) {
  const { right, tail, next, adjacent, inMultiline } = context;
  // Compare the first nonblank suggestion line as it would appear in the editor.
  if (next) {
    const code = next.trimStart();
    const body = text.replace(/^(?:[ \t]*\n)+/, "");
    const first = body.split("\n", 1)[0]!;
    if (code.length > 2 && first.trim()) {
      const line =
        body === text ? adjacent.before + restoreSpacing(gap, first, inMultiline) : first;
      if (line.trim() === code) {
        const match = context.matchGoSuffix(code + body.slice(first.length));
        if (match) {
          return { text: "", stop: match === "copy" || !!reason, reason: "suffix" as const };
        }
      }
    }
    const repeated = "\n" + next;
    for (
      let overlap = text.indexOf(repeated);
      overlap >= 0;
      overlap = text.indexOf(repeated, overlap + 1)
    ) {
      const match = context.matchGoSuffix(text.slice(overlap).trimStart());
      if (!match) continue;
      // A truncated prefix can omit the enclosing function. Don't consume
      // a closing brace needed by a block opened in the suggestion itself.
      if (code === "}" && braceDepth(text.slice(0, overlap)) > 0) continue;
      if (code.length <= 2 && braceDepth(gap.left + text.slice(0, overlap) + right) !== 0) continue;
      text = text.slice(0, overlap);
      if (match === "copy") reason = "suffix";
      break;
    }
  }
  text = text.trimEnd();
  if (inMultiline) {
    const overlap = tailOverlap(text, tail, gap.left);
    if (overlap) text = text.slice(0, -overlap).trimEnd();
  } else {
    text = trimClosingSyntax(text, tail, gap.left);
  }

  return guardAdjacent(
    adjacent,
    { text: restoreSpacing(gap, text, inMultiline), stop: !!reason, reason },
    "code",
  );
}

export function finish(gap: Gap, raw: string, mode?: Multiline) {
  return processGo(gap, raw, mode).text;
}

export function boundary(gap: Gap, raw: string, mode?: Multiline) {
  return processGo(gap, raw, mode).stop;
}

export function restoreSpacing(
  gap: Gap,
  text: string,
  inMultiline = gap.goMultiline ?? inGoMultilineToken(gap.left),
) {
  // Some text-completion servers strip the first space. Restore only a
  // missing separator before a word in a simple expression.
  if (!inMultiline && /^[\p{L}\p{N}_]/u.test(text)) {
    const line = gap.left.slice(gap.left.lastIndexOf("\n") + 1);
    if (
      !/["'\x60]|\/\/|\/\*/.test(line) &&
      /(?:[\w)\]](?:[ \t]+(?:[+*/%<>&|^-]|==|!=|<=|>=|&&|\|\||:?=)|,))$/.test(line) &&
      !/\b(?:return|case)\s+[+*^-]$/.test(line)
    ) {
      text = " " + text;
    }
  }
  return text.trim() ? text : "";
}

export function validateTemplate(value: string) {
  if (
    value.length > 4096 ||
    value.split("{{prefix}}").length !== 2 ||
    value.split("{{suffix}}").length !== 2 ||
    value.split("{{context}}").length > 2 ||
    /\{\{|\}\}/.test(value.replace(/\{\{(prefix|suffix|context)\}\}/g, ""))
  ) {
    throw Error("Invalid custom template");
  }
}
