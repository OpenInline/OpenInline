import { blockEnd, tailOverlap, trimClosingSyntax } from "./syntax";

// Lifetimes such as 'static aren't character literals. A raw string can
// contain quotes and comment markers until the matching number of hashes.
export function* rustTokens(source: string, commas = false) {
  const tokens =
    /\/\/[^\n]*|\/\*|r(#{0,255})"[\s\S]*?(?:"\1|$)|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\\n])'|[,{}()\[\]]/gu;
  let match;
  while ((match = tokens.exec(source))) {
    if (!commas && match[0] === ",") continue;
    if (match[0] === "/*") {
      // Block comments nest in Rust. Strings and line comments inside
      // them have no special meaning until the outer comment closes.
      const markers = /\/\*|\*\//g;
      markers.lastIndex = tokens.lastIndex;
      let depth = 1;
      while (depth) {
        const marker = markers.exec(source);
        if (!marker) return;
        depth += marker[0] === "/*" ? 1 : -1;
      }
      tokens.lastIndex = markers.lastIndex;
    } else {
      yield match;
    }
  }
}

const rustBlock = /^(?:match|loop|(?:pub(?:\([^()\n]+\))?\s+)?(?:async\s+)?fn)\b/;

export function startsRustBlock(text: string) {
  return rustBlock.test(text) || /^let\s+[^;{}=]+=[^;{}]+\belse\s*\{/.test(text);
}

export function rustClosure(text: string) {
  return /^\s*(?:move\s+)?\|[^|\n]*\|\s*(?:->\s*[^\n{]+)?\{/.test(text);
}

// Some models start an inline body with a newline. Skip leading comments
// because they would hide the closing brace on the cursor line.
export function rustBody(text: string) {
  text = text.trimStart();
  while (text.startsWith("//")) {
    const newline = text.indexOf("\n");
    if (newline < 0) return { text: "", multiline: false };
    text = text.slice(newline + 1).trimStart();
  }

  const multiline = /^(?:let|if|match|loop|while|for)\b/.test(text);
  if (!multiline) return { text, multiline };

  // Count the opening brace in the editor. The returned end offset includes
  // that synthetic opener and the closing brace already after the cursor.
  const end = blockEnd("{" + text, rustTokens);
  if (end === undefined) return { text, multiline };
  return { text: text.slice(0, end - 2).trimEnd(), multiline, complete: true };
}

// In Rust, the editor may already contain the propagation operator after
// a closing delimiter. Strip it only when the closer belongs to the editor.
function rustOverlap(text: string, tail: string, left: string) {
  const copied = /^([)\]]+)\?/.exec(tail);
  if (!copied) return tailOverlap(text, tail, left, rustTokens);

  const closers = copied[1]!;
  const semicolon = tail[copied[0].length] === ";" && text.endsWith(";") ? 1 : 0;
  const end = text.length - semicolon;
  const operator = text[end - 1] === "?" ? 1 : 0;
  const count = tailOverlap(text.slice(0, end - operator), closers, left, rustTokens);
  if (count === closers.length) return count + operator + semicolon;
  if (tail.length > copied[0].length + semicolon && text.endsWith(tail)) return tail.length;
  return operator ? semicolon : count + semicolon;
}

export function trimRustTail(text: string, tail: string, left: string) {
  return trimClosingSyntax(text, tail, left, rustTokens, rustOverlap);
}
