import { blockEnd, jsTokens } from "./syntax";

const declaration = /^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(?:class|interface)\b/;
const syntax = new RegExp(jsTokens.source + "|;", "g");
const functionHead = /\bfunction\s*\*?\s*[\w$]*\s*\(/;

// Destructured parameters and inline TypeScript shapes can both contain
// braces before the body. Only consider a body after the parameter list.
export function scriptBlock(text: string) {
  let parens = 0;
  let shapeDepth = 0;
  let returnTypeEnd = -1;
  for (const match of text.matchAll(syntax)) {
    const token = match[0];
    if (shapeDepth) {
      if (token === "{") shapeDepth++;
      if (token === "}") {
        shapeDepth--;
        if (!shapeDepth && !parens) returnTypeEnd = match.index + 1;
      }
      continue;
    }
    if (!parens && token === ";") return;
    if (token === "(") parens++;
    if (token === ")") parens--;
    if (token !== "{") continue;

    const header = text.slice(0, match.index).trimEnd();
    const arrow = header.endsWith("=>");
    const fn = functionHead.test(header);
    const signature = /\)(?:\s*:\s*[\w$.[\]<>]+)?$/.test(header);
    if (!arrow && !(fn && signature) && (parens > 0 || /\)\s*:$/.test(header))) {
      shapeDepth = 1;
      continue;
    }

    const typed = header.length === returnTypeEnd && !parens;
    const method = (signature || typed) && !/^(?:new|return|throw)\b/.test(header);
    if (!arrow && !method && !declaration.test(header)) return;

    const size = blockEnd(text.slice(match.index), jsTokens);
    return {
      end: size === undefined ? undefined : match.index + size,
      callback: arrow || parens > 0,
    };
  }
}

// Wait for a top-level semicolon. The next line might continue a chain,
// and a semicolon in a nested callback belongs to the callback.
export function scriptReturnEnd(before: string, text: string) {
  if (!/^\s*return\b/.test(before) || !text.includes(";")) return;
  const source = before + text;
  let depth = 0;
  for (const match of source.matchAll(syntax)) {
    const token = match[0];
    if (token.length !== 1) continue;
    if (token === ";") {
      if (depth) continue;
      const end = match.index + 1;
      if (end > before.length && /^[ \t]*\n/.test(source.slice(end))) return end - before.length;
      return;
    }
    depth += "([{".includes(token) ? 1 : -1;
    if (depth < 0) return;
  }
}

// Only a tag at the insertion's outer level can echo the editor's closing
// tag. Keep nested elements and ignore strings and markup inside expressions.
export function jsxClosingTag(text: string, tail: string) {
  const closing = /^\s*<\/([\w$.:-]*)\s*>/.exec(tail);
  if (!closing || !text.includes("</")) return;

  const tags = /\{|<(\/?)([\w$.:-]*)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/g;
  let depth = 0;
  let match;
  while ((match = tags.exec(text))) {
    if (match[0] === "{") {
      const end = blockEnd(text.slice(match.index), jsTokens);
      if (!end) return;
      tags.lastIndex = match.index + end;
      continue;
    }

    if (match[2] !== closing[1] || (!match[1] && match[0].endsWith("/>"))) continue;
    if (!match[1]) depth++;
    else if (depth) depth--;
    else return match.index;
  }
}
