import { pythonTokens } from "./syntax";

// A return-like line inside a docstring is prose. A completed docstring
// elsewhere in the file should have no effect on the current statement.
export function inPythonString(left: string) {
  if (!left.includes('"""') && !left.includes("'''")) return false;
  const start = left.lastIndexOf("\n") + 1;
  for (const match of (left + " ").matchAll(pythonTokens)) {
    if (match.index >= start) return false;
    if (match.index + match[0].length > start) return true;
  }
  return false;
}

// Keep offsets into the original insertion. A newline inside a triple-quoted
// string is part of the value, even if the next line starts at column zero.
function* logicalLines(source: string) {
  const code = source.replace(pythonTokens, (token) => {
    if (token.startsWith("#")) return " ".repeat(token.length);
    if (token.startsWith('"') || token.startsWith("'")) return "x".padEnd(token.length);
    return token;
  });

  let start = 0;
  let depth = 0;
  for (const match of code.matchAll(/[()[\]{}]|\n/g)) {
    const symbol = match[0];
    const index = match.index;
    if (symbol !== "\n") {
      depth += "([{".includes(symbol) ? 1 : -1;
      if (depth < 0) return;
    } else if (!depth && code[index - 1] !== "\\") {
      yield { start, text: code.slice(start, index), end: index };
      start = index + 1;
    }
  }
  yield { start, text: code.slice(start), end: code.length };
}

const branches = ["else", "elif", "except", "finally"];

export function pythonStop(before: string, text: string) {
  const returning = /^[ \t]+return\b/.test(before);
  if (before.trim() && !returning) return;

  const source = before + text;
  let inBlock = false;
  for (const line of logicalLines(source)) {
    if (returning) {
      if (line.end < source.length) {
        return { end: line.end - before.length, reason: "line" as const };
      }
      return;
    }

    const content = line.text.trim();
    if (!content) continue;
    if (!inBlock) {
      if (content.startsWith("@")) continue;
      if (!content.endsWith(":")) return;
      inBlock = true;
      continue;
    }

    const indent = line.text.length - line.text.trimStart().length;
    if (indent > before.length) continue;
    if (indent === before.length) {
      if (/^(?:else|elif|except|finally)\b/.test(content)) continue;
      // Don't commit a stop while the server is still sending a branch keyword.
      if (line.end === source.length && branches.some((word) => word.startsWith(content))) continue;
    }
    return { end: line.start - before.length, reason: "block" as const };
  }
}

// The next chunk after a list element may be the start of "for" or
// "async for". Don't stop at the newline before that keyword arrives.
export function listContinuation(text: string, newline: number) {
  const first = text.slice(0, newline);
  if (/\bfor\b/.test(first.replace(pythonTokens, " "))) return true;
  const following = text
    .slice(newline + 1)
    .trimStart()
    .replace(/^async[ \t]+/, "async ");
  return (
    /^(?:async\s+)?for\b/.test(following) ||
    "for".startsWith(following) ||
    "async for".startsWith(following)
  );
}
