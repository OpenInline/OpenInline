import { braceDepth, goCursorToken, type Gap } from "./fim";
import { goTokens, javaTokens, jsTokens, pythonTokens } from "./syntax";
import { rustTokens } from "./rust";
import type { Rules } from "./languages";

// A language label is only evidence of a wrapper in the matching language.
// Leave Markdown, unknown formats and ordinary inline backticks alone.
const formats: Partial<Record<Rules, { labels: string[]; tokens: RegExp | typeof rustTokens }>> = {
  go: { labels: ["go", "golang"], tokens: goTokens },
  java: { labels: ["java"], tokens: javaTokens },
  javascript: { labels: ["js", "jsx", "javascript"], tokens: jsTokens },
  typescript: { labels: ["ts", "tsx", "typescript"], tokens: jsTokens },
  python: { labels: ["py", "python"], tokens: pythonTokens },
  rust: { labels: ["rs", "rust"], tokens: rustTokens },
};

// Look for a token that consumes a sentinel just beyond the cursor.
// A closed quote at the cursor must not disable filtering.
function insideLiteral(left: string, pattern: RegExp | typeof rustTokens) {
  const source = left + "Z";
  const tokens = typeof pattern === "function" ? pattern(source) : source.matchAll(pattern);
  for (const token of tokens) {
    if (token.index + token[0].length > left.length) return true;
  }
  return false;
}

// Compute the typed part once, before the stream starts. Only a keyword at
// the beginning of a statement can be safely joined to an echoed keyword.
function keywordPrefix(before: string) {
  const line = before.slice(before.lastIndexOf("\n") + 1).trimStart();
  if (!line) return;
  for (const keyword of ["return", "case"]) {
    if (keyword.startsWith(line) || keyword === line.trimEnd()) {
      return { keyword, typed: line.length };
    }
  }
}

function repairKeyword(prefix: ReturnType<typeof keywordPrefix>, text: string, finished: boolean) {
  if (!prefix) return text;
  const { keyword, typed } = prefix;
  const candidate = text.trimStart();
  if (!finished && keyword.startsWith(candidate)) return "";
  if (!candidate.startsWith(keyword)) return text;

  // Go permits punctuation directly after a keyword. Keep longer identifiers.
  const rest = candidate.slice(keyword.length);
  if (/^[\p{L}\p{Nd}_]/u.test(rest)) return text;
  if (typed > keyword.length) return rest.replace(/^[ \t]+/, "");
  return candidate.slice(typed);
}

function trimSurplusBrace(before: string, right: string, text: string) {
  // A matching brace alone could close an inner block. Require a visible
  // function boundary and a surplus close after joining both sides.
  const close = /\r?\n([ \t]*)}\s*$/.exec(text);
  if (!close || /^\r?\n([ \t]*)}[ \t]*(?:\r?\n|$)/.exec(right)?.[1] !== close[1]) return text;
  const body = text.slice(0, close.index);
  const end = /^}[ \t]*\r?$/m.exec(right);
  if (!end || !body.trim() || braceDepth(body) !== 0 || braceDepth(text) !== -1) return text;
  const suffix = right.slice(0, end.index + 1);
  return braceDepth(before + body + suffix) === 0 && braceDepth(before + text + suffix) === -1
    ? body
    : text;
}

// Reject ambiguous answers instead of guessing which part of the explanation
// belongs at the cursor. Ignore examples inside generated literals and comments.
function mixedAnswer(text: string, tokens: RegExp | typeof rustTokens) {
  const markers =
    /^[ \t]*(?:`{3}|Looking at (?:the|this) |Based on (?:the|this) |Here(?:'s| is) (?:the|a) )/gm;
  for (const marker of text.matchAll(markers)) {
    if (!insideLiteral(text.slice(0, marker.index), tokens)) return true;
  }
  return false;
}

export function hostedOutput(gap: Gap, rules: Rules) {
  const format = formats[rules];
  if (!format) return;

  if (rules === "go") {
    // A clipped prefix can contain just the closing half of a struct tag.
    const token = gap.goToken ?? goCursorToken(gap.left);
    if (token === "raw" || token === "quoted") {
      // Never rewrite literal content. A multiline fence cannot be valid
      // inside either Go string: raw strings forbid ticks, quoted ones newlines.
      return (raw: string) => (/^\s*`{3}[^\n]*\n/.test(raw) ? "" : raw);
    }
    if (token !== "code" || gap.goMultiline) return;
  } else if (insideLiteral(gap.left, format.tokens)) {
    return;
  }

  const start = rules === "go" ? gap.left.search(/^func[ \t]+/m) : -1;
  const before = start >= 0 ? gap.left.slice(start) : "";
  const prefix = keywordPrefix(before);

  return (raw: string, finished: boolean) => {
    // Wait for a whole fenced answer, even if its opening ticks span deltas.
    // Never expose prose after the fence or accept the first of several blocks.
    if (/^\s*`{1,2}[ \t]*$/.test(raw)) {
      if (!finished) return "";
      const canBeEmptyString = rules === "go" || rules === "javascript" || rules === "typescript";
      return canBeEmptyString && raw.trim() === "``" ? raw : "";
    }
    if (/^\s*`{3}/.test(raw)) {
      if (!finished) return "";
      const wrapped = /^\s*`{3}([\w-]*)[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*`{3}\s*$/.exec(raw);
      if (!wrapped || (wrapped[1] && !format.labels.includes(wrapped[1].toLowerCase()))) return "";
      raw = wrapped[2]!;
    }
    if (mixedAnswer(raw, format.tokens)) return "";
    if (!before) return raw;
    return trimSurplusBrace(before, gap.right, repairKeyword(prefix, raw, finished));
  };
}
