import { adjacentContext, guardAdjacent } from "./adjacent";
import type { Gap, StopReason } from "./fim";
import { javaTokens, trimClosingSyntax } from "./syntax";

type Result = { text: string; stop: boolean; reason: StopReason | undefined };

// Match literals as single tokens. Changing a quoted value distinguishes two
// otherwise similar calls, and punctuation inside a string is never a boundary.
const codeToken = /[$\p{L}\p{N}_]+|\+\+|--|\S/u;
const tokens = new RegExp(javaTokens.source + "|" + codeToken.source, "gu");

function insideLiteralOrComment(left: string) {
  // An unfinished token consumes the extra space, including after an escaped quote.
  for (const match of (left + " ").matchAll(javaTokens)) {
    if (match.index + match[0].length > left.length) return true;
  }
  return false;
}

function repeatsOperand({ left, right }: Gap, text: string) {
  const name = text.trim();
  if (!/^[a-zA-Z_$][\w$]*$/.test(name) || !/^\s*(?:[);,\]]|&&|\|\||$)/.test(right)) return false;

  // Only the whole right operand of a simple equality. Leave != (NaN
  // checks), field access, arithmetic and comparisons outside the gap alone.
  const lhs = /(?:^|[({;,?:]|\breturn\b|&&|\|\|)\s*([\w$]+)\s*==\s*$/.exec(left);
  if (lhs?.[1] !== name) return false;

  const declaration = /\b(?:(?:float|double)\s+|volatile\s+[\w$]+\s+)([\w$]+)/g;
  for (const source of [left, right]) {
    for (const match of source.matchAll(declaration)) {
      if (match[1] === name) return false;
    }
  }
  return true;
}

// Bound the work to a fixed set of short periods, once per finished stream.
// Require at least four copies and 36 tokens of call structure. A repeated
// primitive, list of nulls or short fluent idiom is insufficient evidence.
const minLoopTokens = 36;

function loopingCall(parts: string[]) {
  for (let width = 4; width <= Math.min(32, parts.length / 4); width++) {
    let run = width;
    const threshold = Math.max(minLoopTokens, 4 * width);
    for (let i = width; i < parts.length; i++) {
      run = parts[i] === parts[i - width] ? run + 1 : width;
      if (run !== threshold) continue;
      const unit = parts.slice(i + 1 - width, i + 1);
      if (unit.includes("(") && unit.includes(".") && !unit.includes(";")) return true;
    }
  }
  return false;
}

const closing = new Map([
  ["(", ")"],
  ["[", "]"],
  ["{", "}"],
]);

// The suffix can supply an entire argument as well as a closing delimiter.
// Only consult the cursor line and any immediately following closers.
function closesInEditor(stack: string[], right: string) {
  const tail = right.trimStart();
  if (tail.startsWith(stack.slice().reverse().join(""))) return true;
  for (const match of tail.split("\n", 1)[0]!.matchAll(javaTokens)) {
    const close = closing.get(match[0]);
    if (close) stack.push(close);
    else if (match[0] === stack.at(-1)) {
      stack.pop();
      if (!stack.length) return true;
    } else if (match[0].length === 1) return false;
  }
  return false;
}

// A server token limit may land exactly on a valid edit. Recover the first
// statement only when the tail is incomplete. Semicolons in a for header,
// lambda body or quoted literal are never recovery points.
function cappedEnd(gap: Gap, text: string, parts: RegExpExecArray[]) {
  const stack: string[] = [];
  const inHeader = /\bfor\s*\([^\n{}]*$/.test(gap.left);
  let firstStatement = 0;
  for (const part of parts) {
    const token = part[0];
    const close = closing.get(token);
    if (close) stack.push(close);
    else if (token === stack.at(-1)) stack.pop();
    else if (token === ";" && !stack.length && !inHeader && !firstStatement) {
      firstStatement = part.index + 1;
    }
  }

  const last = parts.at(-1)?.[0] ?? "";
  if (last.startsWith("/*") && !last.endsWith("*/")) return firstStatement;
  if (stack.length && !closesInEditor(stack, gap.right)) return firstStatement;
  if (last === ";" || last === "}" || last.startsWith("//") || last.endsWith("*/"))
    return text.length;

  const tail = gap.right.trimStart();
  if (firstStatement && !tail.startsWith(";")) return firstStatement;
  if (!tail || /^[;)}\]]/.test(tail)) {
    if (/^[.,=+*/?:&|-]$/.test(last)) return firstStatement;
    if (/^["']/.test(last) && insideLiteralOrComment(last)) return firstStatement;
  }
  return text.length;
}

export function finishJava(gap: Gap, result: Result, tokenLimit: boolean): Result {
  const { text } = result;
  const capped = tokenLimit && !result.stop;
  const comparison = repeatsOperand(gap, text);
  if (!comparison && !capped && text.length < minLoopTokens) return result;
  if (insideLiteralOrComment(gap.left)) return result;
  if (comparison) return { text: "", reason: "filter", stop: true };

  const parts = [...text.matchAll(tokens)];
  const end = capped ? cappedEnd(gap, text, parts) : text.length;
  const kept = parts.filter((part) => part.index < end);
  if (kept.length >= minLoopTokens && loopingCall(kept.map((part) => part[0]))) {
    return { text: "", reason: "repetition", stop: true };
  }
  if (end === text.length) return result;

  const context = adjacentContext(gap);
  const statement = trimClosingSyntax(text.slice(0, end), context.tail, gap.left, javaTokens);
  return guardAdjacent(context, { text: statement, reason: "limit", stop: true }, "code");
}
