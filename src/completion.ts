import { boundedOutput, outputLimit } from "./output";
import {
  codeContext,
  processGo,
  restoreSpacing,
  tailOverlap,
  type Gap,
  type Multiline,
} from "./fim";
import { markdownContext, processMarkdown } from "./markdown";
import { guardAdjacent } from "./adjacent";
import type { Rules } from "./languages";

const indent = (s: string) => /^[ \t]*/.exec(s)![0];

// Count braces in generated code only. Quoted strings and comments can contain '}'.
function blockEnd(text: string) {
  let depth = 0;
  const tokens =
    /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|\x60(?:\\.|[^\x60\\])*\x60?|[{}]/g;
  for (const t of text.matchAll(tokens)) {
    if (t[0] === "{") depth++;
    if (t[0] === "}" && --depth === 0) {
      const end = t.index! + 1;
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

function processor(gap: Gap, mode: Multiline, rules: Rules) {
  if (rules === "markdown") {
    const context = markdownContext(gap);
    return (raw: string) => processMarkdown(gap, raw, context);
  }

  const context = codeContext(gap);
  if (rules === "go") return (raw: string) => processGo(gap, raw, mode, context);

  return (raw: string) => {
    const result = processCode(gap, raw, mode, rules, context);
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

function processCode(
  gap: Gap,
  raw: string,
  mode: Multiline,
  rules: Rules,
  context: ReturnType<typeof codeContext>,
) {
  if (mode === "adaptive") mode = "auto";

  let { text, reason } = boundedOutput(raw);
  text = text.replace(/\r\n?/g, "\n");
  const { tail, next, adjacent } = context;
  const { before } = adjacent;
  const blank = !before.trim();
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
  if (next) {
    const repeated = lines.findIndex((line, i) => i > 0 && line.trimEnd() === next);
    if (repeated > 0 && (next.trim().length > 1 || indent(next).length < indent(before).length)) {
      if (repeated < lines.length - 1) reason = "suffix";
      lines.length = repeated;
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
  const overlap = tailOverlap(text, tail, gap.left, rules === "python");
  if (overlap) text = text.slice(0, -overlap).trimEnd();
  return { text: restoreSpacing(gap, text), stop: !!reason, reason };
}
