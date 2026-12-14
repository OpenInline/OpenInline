import { boundedOutput, outputLimit } from "./output";
import {
  codeContext,
  processGo,
  protectClosingSyntax,
  restoreSpacing,
  tailOverlap,
  type Gap,
  type Multiline,
} from "./fim";
import { markdownContext, processMarkdown } from "./markdown";
import { guardAdjacent } from "./adjacent";
import type { Rules } from "./languages";

const indent = (line: string) => /^[ \t]*/.exec(line)![0];

// Count braces in generated code only. Quoted strings and comments can contain '}'.
function blockEnd(text: string) {
  let depth = 0;
  const tokens =
    /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|\x60(?:\\.|[^\x60\\])*\x60?|[{}]/g;
  for (const token of text.matchAll(tokens)) {
    if (token[0] === "{") depth++;
    if (token[0] !== "}") continue;
    depth--;

    if (depth === 0) {
      const end = token.index + 1;
      if (/^\s*(?:else|catch|finally)\b/.test(text.slice(end))) continue;
      return end;
    }
  }
}

function pythonEnd(lines: string[], base: string) {
  if (!lines[0]?.trimEnd().endsWith(":")) return;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim() || indent(line).length > base.length) continue;
    if (/^\s*(?:else|elif|except|finally)\b/.test(line)) continue;
    // A stream may end partway through an "else" or "except" token.
    if (
      i === lines.length - 1 &&
      ["else", "elif", "except", "finally"].some((word) => word.startsWith(line.trim()))
    ) {
      continue;
    }
    return i;
  }
}

// Python continues a return expression across lines inside brackets or after
// a backslash. Leave multiline strings and incomplete literals on the normal path.
function endsPythonReturn(left: string, before: string, first: string) {
  if (!/^[ \t]+return\b/.test(before)) return false;
  if (/"{3}|'{3}/.test(left) || /"{3}|'{3}/.test(first)) return false;
  const code = (before + first).replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#.*$/g, "");
  if (/['"]|\\\s*$/.test(code)) return false;
  let depth = 0;
  for (const delimiter of code.match(/[()[\]{}]/g) ?? []) {
    depth += "([{".includes(delimiter) ? 1 : -1;
    if (depth < 0) return false;
  }
  return depth === 0;
}

const branchStart = /^(?:}\s*)?(?:else|elif|except|finally|catch)\b/;

// A comment or block header can introduce several different statements.
// Include its body when deciding whether a later line echoes the suffix.
function suffixStatement(suffix: string) {
  const lines = suffix.trimEnd().split("\n");
  let header = 0;
  while (header < lines.length - 1 && /^\s*(?:\/\/|#|\/\*|\*|$)/.test(lines[header]!)) {
    header++;
  }

  const base = indent(lines[header]!).length;
  let end = header + 1;
  while (end < lines.length) {
    const line = lines[end]!;
    const depth = indent(line).length;
    if (!line.trim() || depth > base) {
      end++;
      continue;
    }
    if (depth < base) break;

    const hasBody = end > header + 1 || lines[header]!.endsWith("{");
    const trimmed = line.trimStart();
    if (hasBody && branchStart.test(trimmed)) {
      end++;
      continue;
    }
    if (hasBody && /^(?:}|end\s*$)/.test(trimmed)) {
      end++;
      if (lines[end] && branchStart.test(lines[end]!.trimStart())) continue;
    }
    break;
  }
  return lines.slice(0, end).map((line) => line.trimEnd());
}

function suffixMatch(lines: string[], start: number, statement: string[]) {
  for (const [offset, expected] of statement.entries()) {
    const line = lines[start + offset];
    if (line === undefined) return "pending";
    if (line.trimEnd() === expected) continue;
    if (start + offset === lines.length - 1 && expected.startsWith(line)) return "pending";
    return;
  }

  // An indented continuation or a streamed branch can still extend a block.
  let following = start + statement.length;
  while (following < lines.length && !lines[following]!.trim()) following++;
  const line = lines[following];
  if (!line) return "pending";
  if (indent(line).length > indent(statement[0]!).length) return;

  const continuation = line.trimStart();
  if (branchStart.test(continuation)) return;
  const branches = ["else", "elif", "except", "finally", "catch"];
  if (branches.some((branch) => branch.startsWith(continuation))) return "pending";
  return "copy";
}

function processor(gap: Gap, mode: Multiline, rules: Rules) {
  if (rules === "markdown") {
    const context = markdownContext(gap);
    return (raw: string) => processMarkdown(gap, raw, context);
  }

  const context = codeContext(gap, rules === "go");
  if (rules === "go") return (raw: string) => processGo(gap, raw, mode, context);

  const statement = context.next ? suffixStatement(context.adjacent.next) : [];
  return (raw: string) => {
    const result = processCode(gap, raw, mode, rules, context, statement);
    return guardAdjacent(context.adjacent, result, "code");
  };
}

export function processCompletion(gap: Gap, raw: string, mode: Multiline, rules: Rules) {
  return processor(gap, mode, rules)(raw);
}

// Retain one extra character to distinguish exact-limit output from overflow.
// A benchmark may keep draining the response for usage after a local stop.
export function completionStream(gap: Gap, mode: Multiline, rules: Rules, marker?: string) {
  const process = processor(gap, mode, rules);
  let raw = "";
  let stopped: ReturnType<typeof process> | undefined;

  return (delta: string) => {
    if (stopped) return stopped;

    raw += delta.slice(0, outputLimit + 1 - raw.length);
    if (marker && raw.includes(marker)) {
      stopped = { text: "", stop: true, reason: "marker" };
      return stopped;
    }

    const result = process(raw);
    if (result.stop) stopped = result;
    return result;
  };
}

// In Rust, the editor may already contain the propagation operator after
// a closing delimiter. Strip it only when the closer belongs to the editor.
function rustOverlap(text: string, tail: string, left: string) {
  const copied = /^([)\]]+)\?/.exec(tail);
  if (!copied) return tailOverlap(text, tail, left);

  const closers = copied[1]!;
  const semicolon = tail[copied[0].length] === ";" && text.endsWith(";") ? 1 : 0;
  const end = text.length - semicolon;
  const operator = text[end - 1] === "?" ? 1 : 0;
  const count = tailOverlap(text.slice(0, end - operator), closers, left);
  if (count === closers.length) return count + operator + semicolon;
  if (tail.length > copied[0].length + semicolon && text.endsWith(tail)) return tail.length;
  return operator ? semicolon : count + semicolon;
}

function processCode(
  gap: Gap,
  raw: string,
  mode: Multiline,
  rules: Rules,
  context: ReturnType<typeof codeContext>,
  statement: string[],
) {
  if (mode === "adaptive") mode = "auto";

  let { text, reason } = boundedOutput(raw);
  text = text.replace(/\r\n?/g, "\n");
  const { tail, next, adjacent } = context;
  const { before } = adjacent;
  const blank = !before.trim();

  // Some Rust models begin an inline function body with a newline. Wait
  // for the expression instead of treating that first delta as a line stop.
  if (rules === "rust" && mode === "auto" && /\{\s*$/.test(before) && /^\s*}/.test(tail)) {
    text = text.trimStart();
    // A comment alone would hide the closing brace on the cursor line.
    while (text.startsWith("//")) {
      const newline = text.indexOf("\n");
      if (newline < 0) return { text: "", stop: !!reason, reason };
      text = text.slice(newline + 1).trimStart();
    }
    // A binding or a block header alone would leave the body unfinished.
    // Count the opening brace already in the editor and keep nested braces.
    if (/^(?:let|if|match|loop|while|for)\b/.test(text)) {
      const end = blockEnd("{" + text);
      if (end !== undefined) {
        return { text: text.slice(0, end - 2).trimEnd(), stop: true, reason: "block" as const };
      }
      mode = "multiline";
    }
  }

  const firstBreak = text.indexOf("\n");
  if (firstBreak >= 0 && (mode === "singleLine" || (mode === "auto" && !blank && tail.trim()))) {
    text = text.slice(0, firstBreak);
    reason = "line";
  }
  if (
    firstBreak >= 0 &&
    mode === "auto" &&
    rules === "python" &&
    endsPythonReturn(gap.left, before, text.slice(0, firstBreak))
  ) {
    text = text.slice(0, firstBreak);
    reason = "line";
  }
  if (blank && mode !== "singleLine") text = text.replace(/^(?:[ \t]*\n)+/, "");
  const lines = text.split("\n");
  const first = lines[0]!;
  if (blank && before.length) {
    // The prefix sent to the model omits the current line's indentation.
    // Some servers strip part of it. Keep the editor's indentation exactly once.
    if (rules !== "generic") {
      lines[0] = first.trimStart();
    } else if (first.startsWith(before)) {
      lines[0] = first.slice(before.length);
    }
  }
  if (mode === "auto" && rules === "python" && blank) {
    const end = pythonEnd(lines, before);
    if (end !== undefined) {
      lines.length = end;
      reason = "block";
    }
  }

  if (next && (next.trim().length > 1 || indent(next).length < indent(before).length)) {
    for (let index = 1; index < lines.length; index++) {
      if (lines[index]!.trimEnd() !== next) continue;
      // An unindented Rust match arm can close at the same column as the
      // surrounding function. Keep the brace that closes generated code.
      if (rules === "rust" && next.trim() === "}") {
        const throughBrace = lines
          .slice(0, index + 1)
          .join("\n")
          .trimEnd();
        if (!tailOverlap(throughBrace, "}", gap.left)) continue;
      }

      const match = suffixMatch(lines, index, statement);
      if (!match) continue;

      if (match === "copy") reason = "suffix";
      lines.length = index;
      break;
    }
  }

  text = lines.join("\n").trimEnd();

  // Keep arguments the user has already supplied. Empty parentheses can
  // belong to the last call of a chain, so let suffix matching handle those.
  if (rules !== "generic" && /\.$/.test(before) && /^\s*\(\s*[^\s)]/.test(tail)) {
    // Allow a nested argument such as str(x), without consuming a chain.
    const name = /^([$_\p{L}][$_\p{L}\p{N}]*)\s*\((?:[^()\n]|\([^()\n]*\))*\)\s*;?$/u.exec(text);
    if (name) {
      if (text.endsWith(";")) reason = "suffix";
      return { text: name[1]!, stop: !!reason, reason };
    }
  }
  if (
    mode === "auto" &&
    rules !== "generic" &&
    rules !== "python" &&
    blank &&
    (/^(?:for|if|while|switch|try|do|function|class)\b/.test(text) ||
      (rules === "rust" && /^(?:match|loop|(?:pub\s+)?(?:async\s+)?fn)\b/.test(text)) ||
      ((rules === "typescript" || rules === "javascript") &&
        /^(?:export\s+)?(?:async\s+function\b|(?:const|let)\s+\w+[^\n]*=>\s*\{)/.test(text)))
  ) {
    const end = blockEnd(text);
    if (
      end &&
      /^;?[ \t]*\n\s*\S/.test(text.slice(end)) &&
      !/^\s*(else|catch|finally|while)\b/.test(text.slice(end)) &&
      !["else", "catch", "finally", "while"].some((word) => word.startsWith(text.slice(end).trim()))
    ) {
      text = text.slice(0, text[end] === ";" ? end + 1 : end);
      reason = "block";
    }
  }
  if (rules === "rust") text = protectClosingSyntax(text, tail, before);
  const overlap =
    rules === "rust"
      ? rustOverlap(text, tail, gap.left)
      : tailOverlap(text, tail, gap.left, rules === "python");
  if (overlap) {
    text = text.slice(0, -overlap).trimEnd();
    if (rules === "rust") text = protectClosingSyntax(text, tail, before);
  }
  return { text: restoreSpacing(gap, text, context.inMultiline), stop: !!reason, reason };
}
