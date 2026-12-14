import { maskGoLiterals } from "./fim";
import { goTokens } from "./syntax";

export const methodScanUnits = 65_536;
export const excerptLimit = 3072;
export const maxMethods = 4;
export const maxSignatureBytes = 512;

const recentLimit = 4096;

export interface SelectorHint {
  prefix: string;
  recent: Map<string, number>;
}

// Use the prompt already in memory. Do not read editor history or other tabs.
export function selectorHint(left: string, selector: RegExpExecArray): SelectorHint {
  const prefix = selector[0].slice(selector[1]!.length + 1);
  const recent = new Map<string, number>();
  const nearby = maskGoLiterals(
    left.slice(Math.max(0, selector.index - recentLimit), selector.index),
  );
  for (const symbol of nearby.matchAll(/(?<![\p{L}\p{N}_])\p{Lu}[\p{L}\p{N}_]*/gu)) {
    recent.set(symbol[0], symbol.index + 1);
  }
  return { prefix, recent };
}

function priority(name: string, hint: SelectorHint) {
  const matches = hint.prefix && name.startsWith(hint.prefix);
  const recent = hint.recent.get(name) ?? 0;
  return matches ? recentLimit + 1 + recent : recent;
}

// Deliberately handle only simple gofmt-style declarations. Skip ambiguous
// signatures rather than including a function body or a partial declaration.
const receiver =
  /^func \((?:[\p{L}_][\p{L}\p{N}_]* )?\*?([\p{L}_][\p{L}\p{N}_]*)\) (\p{Lu}[\p{L}\p{N}_]*)\([^(){}\r\n]*\)[^{}\r\n]*? \{/gmu;
const declaration = /^type ([\p{L}_][\p{L}\p{N}_]*) (?:struct|interface) \{/gmu;

function methods(code: string, type: string, hint: SelectorHint, budget: number) {
  // A nearby call can refer to a different method. Only narrow the list
  // when the user has typed at least two Unicode characters after the dot.
  const narrow = /^.{2}/u.test(hint.prefix);
  const candidates: { text: string; score: number }[] = [];
  for (const match of code.matchAll(receiver)) {
    if (match[1] !== type) continue;

    const name = match[2]!;
    if (narrow && !name.startsWith(hint.prefix)) continue;
    const text = match[0].slice(0, -2).trimEnd();
    if (text.length > budget || /\b(?:struct|interface)$/.test(text)) continue;

    // A complete name such as Set must survive the four-signature cap
    // even if methods like SetInt were declared or used more recently.
    const score = name === hint.prefix ? Infinity : priority(name, hint);
    candidates.push({ text, score });
  }

  const chosen: string[] = [];
  for (const { text } of candidates.sort((a, b) => b.score - a.score)) {
    const size = Buffer.byteLength(text) + 1;
    if (size > budget) continue;
    chosen.push(text);
    budget -= size;
    if (chosen.length === maxMethods) break;
  }
  return chosen;
}

// Include at most one directly referenced type. Reject nested braces, long
// declarations and incomplete matches at the end of the scan window.
function related(code: string, type: string, selected: string, hint: SelectorHint, budget: number) {
  // Ignore method and field names, qualified names and the receiver itself.
  const localType = /(?<![.\p{L}\p{N}_])\p{Lu}[\p{L}\p{N}_]*(?=[ \t]*(?:[,;)}\]\r\n]|$))/gu;
  const references = new Set(Array.from(selected.matchAll(localType), (match) => match[0]));
  let best: string | undefined;
  let score = -1;
  for (const match of code.matchAll(declaration)) {
    const name = match[1]!;
    if (name === type || !references.has(name)) continue;
    const rank = priority(name, hint);
    if (rank <= score) continue;
    const start = match.index + match[0].length;
    const body = /^[^{}]*}/.exec(code.slice(start, start + budget))?.[0];
    if (!body) continue;
    const text = (match[0] + body).replace(/[ \t]+$/gm, "").replace(/\n{2,}/g, "\n");
    if (Buffer.byteLength(text) + 1 > budget) continue;
    best = text;
    score = rank;
  }
  return best;
}

export function withRelatedTypes(text: string, source: string, hint: SelectorHint) {
  const type = /^type ([\p{L}_][\p{L}\p{N}_]*) (?:struct|interface) \{/u.exec(text)?.[1];
  const available = excerptLimit - Buffer.byteLength(text);
  if (!type || available <= 0) return text;

  const code = source
    .slice(0, methodScanUnits)
    .replace(goTokens, (token) => (token.length === 1 ? token : token.replace(/[^\r\n]/g, " ")));
  const signatures = methods(code, type, hint, Math.min(maxSignatureBytes, available));
  const selected = [text, ...signatures].join("\n");
  const remaining = Math.min(1024, excerptLimit - Buffer.byteLength(selected));
  if (remaining <= 0) return selected;

  const extra = related(code, type, maskGoLiterals(selected), hint, remaining);
  return extra ? selected + "\n" + extra : selected;
}
