import {
  blockEnd,
  javaTokens,
  outerDelimiter,
  jsTokens,
  pythonTokens,
  tailOverlap,
  trimClosingSyntax,
} from "./syntax";
import { jsxClosingTag, scriptBlock, scriptReturnEnd } from "./javascript";
import { inPythonString, listContinuation, pythonStop } from "./python";
import { rustBody, rustClosure, rustTokens, startsRustBlock, trimRustTail } from "./rust";
import { boundedOutput, outputLimit } from "./output";
import { codeContext, processGo, restoreSpacing, type Gap, type Multiline } from "./fim";
import { markdownContext, processMarkdown } from "./markdown";
import { guardAdjacent } from "./adjacent";
import type { Rules } from "./languages";

const indent = (line: string) => /^[ \t]*/.exec(line)![0];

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

  if (rules === "python" && (mode === "auto" || mode === "adaptive") && inPythonString(gap.left)) {
    mode = "multiline";
  }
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

const controlBlock = /^(?:for|if|while|switch|try|do)\b/;

const methodCall = /^([$_\p{L}][$_\p{L}\p{N}]*)\s*\((?:[^()\n]|\([^()\n]*\))*\)\s*;?$/u;

function isScript(rules: Rules) {
  return rules === "javascript" || rules === "typescript";
}

function generatedBlock(text: string, rules: Rules) {
  if (rules === "generic" || rules === "python") return;
  if (controlBlock.test(text)) {
    return { end: blockEnd(text, codeTokens(rules)), callback: false };
  }
  if (isScript(rules)) return scriptBlock(text);
  if (rules === "rust") {
    if (!startsRustBlock(text)) return;
    return { end: blockEnd(text, rustTokens), callback: false };
  }

  const header = text.slice(0, text.indexOf("{")).trimEnd();
  if (header.includes(";")) return;
  const callback = header.endsWith("->");
  if (!callback && !/^class\b/.test(header)) {
    if (!header.includes("(") || header.includes("=")) return;
    if (/^(?:new|return|throw)\b/.test(header)) return;
    if (!/\)(?:\s+throws\s+[\w$., ]+)?$/.test(header)) return;
  }
  return { end: blockEnd(text, javaTokens), callback };
}

function automaticBlockEnd(text: string, rules: Rules) {
  if (!text.includes("{") || !text.includes("}")) return;
  const block = generatedBlock(text, rules);
  if (!block?.end) return;
  const { end, callback } = block;
  const rest = text.slice(end);

  // Include the closing call syntax. A callback may be one argument in
  // a longer expression, or a step in a stream pipeline.
  if (callback) {
    const closing = /^\)*;?/.exec(rest)![0];
    if (rules === "java" && !closing.endsWith(";")) return;
    if (!/^[ \t]*\n\s*[\w$]/.test(rest.slice(closing.length))) return;
    return end + closing.length;
  }

  if (!/^;?[ \t]*\n\s*\S/.test(rest)) return;
  if (/^\s*(else|catch|finally|while)\b/.test(rest)) return;
  if (["else", "catch", "finally", "while"].some((word) => word.startsWith(rest.trim()))) return;
  return text[end] === ";" ? end + 1 : end;
}

function codeTokens(rules: Rules) {
  if (rules === "rust") return rustTokens;
  if (rules === "java") return javaTokens;
  if (rules === "python") return pythonTokens;
  return jsTokens;
}

const javaStatements = new RegExp(javaTokens.source + "|;", "g");

// A newline inside a generated expression doesn't end the insertion.
// The closing punctuation after the cursor still belongs to the editor.
function inlineExpression(
  rules: Rules,
  before: string,
  tail: string,
  text: string,
  newline: number,
) {
  if (rules === "python" && /\[\s*$/.test(before) && /^\s*\]/.test(tail)) {
    if (listContinuation(text, newline)) return { close: "]", tokens: pythonTokens };
  }
  if (rules === "java" && /\.\s*$/.test(before) && /^\s*;/.test(tail)) {
    if (/^\s*(?:\.|$)/.test(text.slice(newline + 1))) return { close: ";", tokens: javaStatements };
  }
  if (!/[,(]\s*$/.test(before) || !/^\s*\)/.test(tail)) return;
  if (rules === "rust" && rustClosure(text)) return { close: ")", tokens: rustTokens };
  if (!isScript(rules)) return;

  if (/=>\s*\(\s*$/.test(text.slice(0, newline))) return { close: ")", tokens: jsTokens };
  const block = scriptBlock(text);
  if (block && (block.callback || /^\s*(?:async\s+)?function\b/.test(text))) {
    return { close: ")", tokens: jsTokens };
  }
}

function repeatedSuffix(
  lines: string[],
  statement: string[],
  rules: Rules,
  left: string,
  context: ReturnType<typeof codeContext>,
) {
  const {
    next,
    adjacent: { before },
  } = context;

  if (!next || (next.trim().length <= 1 && indent(next).length >= indent(before).length)) return;

  for (let index = 1; index < lines.length; index++) {
    if (lines[index]!.trimEnd() !== next) continue;

    // An unindented brace may still belong to the generated block.
    if (rules !== "generic" && rules !== "python" && next.trim() === "}") {
      const throughBrace = lines
        .slice(0, index + 1)
        .join("\n")
        .trimEnd();
      if (!tailOverlap(throughBrace, "}", left, codeTokens(rules))) continue;
    }

    const match = suffixMatch(lines, index, statement);
    if (!match) continue;

    return { index, confirmed: match === "copy" };
  }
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
  const { tail, adjacent } = context;
  const { before } = adjacent;
  const blank = !before.trim();

  if (rules === "rust" && mode === "auto" && /\{\s*$/.test(before) && /^\s*}/.test(tail)) {
    const body = rustBody(text);
    if (body.complete) {
      return {
        text: trimRustTail(body.text, tail, gap.left),
        stop: true,
        reason: "block" as const,
      };
    }

    text = body.text;
    if (body.multiline) mode = "multiline";
  }

  const firstBreak = text.indexOf("\n");
  if (firstBreak >= 0 && mode === "auto" && !blank) {
    const expression = inlineExpression(rules, before, tail, text, firstBreak);
    if (expression) {
      const end = outerDelimiter(text, expression.close, expression.tokens);
      if (end !== undefined) {
        text = text.slice(0, end);
        reason = "suffix";
      }
      mode = "multiline";
    } else if (isScript(rules) && !tail.trim()) {
      const end = scriptReturnEnd(before, text);
      if (end !== undefined) {
        text = text.slice(0, end);
        reason = "line";
      }
    }
  }

  if (firstBreak >= 0 && (mode === "singleLine" || (mode === "auto" && !blank && tail.trim()))) {
    text = text.slice(0, firstBreak);
    reason = "line";
  }
  if (firstBreak >= 0 && mode === "auto" && rules === "python") {
    const stop = pythonStop(before, text);
    if (stop) {
      text = text.slice(0, stop.end);
      reason = stop.reason;
    }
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

  const repeated = repeatedSuffix(lines, statement, rules, gap.left, context);
  if (repeated) {
    if (repeated.confirmed) reason = "suffix";
    lines.length = repeated.index;
  }

  text = lines.join("\n").trimEnd();

  // Keep arguments the user has already supplied. Empty parentheses can
  // belong to the last call of a chain, so let suffix matching handle those.
  if (rules !== "generic" && /\.$/.test(before) && /^\s*\(\s*[^\s)]/.test(tail)) {
    // Allow a nested argument such as str(x), without consuming a chain.
    const name = methodCall.exec(text);
    if (name) {
      if (text.endsWith(";")) reason = "suffix";
      return { text: name[1]!, stop: !!reason, reason };
    }
  }

  if (mode === "auto" && blank) {
    const end = automaticBlockEnd(text, rules);
    if (end !== undefined) {
      text = text.slice(0, end);
      reason = "block";
    }
  }

  if (isScript(rules) && /^\s*<\//.test(tail)) {
    const end = jsxClosingTag(text, tail);
    if (end !== undefined) {
      text = text.slice(0, end).trimEnd();
      reason = "suffix";
    }
  } else if (rules === "rust") {
    text = trimRustTail(text, tail, gap.left);
  } else if (rules === "generic") {
    const overlap = tailOverlap(text, tail, gap.left);
    if (overlap) text = text.slice(0, -overlap).trimEnd();
  } else {
    text = trimClosingSyntax(text, tail, gap.left, codeTokens(rules));
  }

  return { text: restoreSpacing(gap, text, context.inMultiline), stop: !!reason, reason };
}
