export const goTokens =
  /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|`[^`]*(?:`|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|[{}()\[\]]/g;

const comments = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/;
const quoted = /"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/;
const brackets = /[{}()\[\]]/;

function tokensWith(...literals: RegExp[]) {
  const patterns = [...literals, quoted, brackets];
  return new RegExp(patterns.map((pattern) => pattern.source).join("|"), "g");
}

// Regexes can contain braces and literal slashes. Only treat a slash as
// a regex opener in common expression positions, to avoid matching division.
const jsRegex =
  /(?<=^|[=(,:;!&|?]|\breturn|=>)[ \t]*\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\//;
const template = /\x60(?:\\.|[^\x60\\])*\x60?/;
export const jsTokens = tokensWith(comments, jsRegex, template);

// Include unfinished text blocks while their closing quotes are streaming.
const textBlock = /"""(?:\\[\s\S]|[^"\\]|"(?!""))*(?:"""|\\?$)/;
export const javaTokens = tokensWith(comments, textBlock);

const tripleQuoted = /("""|''')(?:\\[\s\S]|(?!\1)[^\\])*(?:\1|\\?$)/;
export const pythonTokens = tokensWith(/#[^\n]*/, tripleQuoted);

type Tokens = RegExp | ((source: string) => Iterable<RegExpExecArray>);

function scan(source: string, tokens: Tokens) {
  return typeof tokens === "function" ? tokens(source) : source.matchAll(tokens);
}

// Count braces in generated code only. Quoted strings and comments can contain '}'.
export function blockEnd(text: string, tokens: Tokens) {
  let depth = 0;
  for (const token of scan(text, tokens)) {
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

const delimiters = new Map([
  [")", "("],
  ["]", "["],
  ["}", "{"],
]);

// Find the delimiter supplied by the editor, even when the server sends
// the end of the expression and the next statement in the same chunk.
export function outerDelimiter(text: string, close: string, tokens: Tokens) {
  if (close !== ";" && !text.includes(close)) return;
  const stack: string[] = [];
  for (const match of scan(text, tokens)) {
    const token = match[0];
    if (token.length !== 1) continue;
    if (!stack.length && token === close) return match.index;
    // Java can leave the final semicolon to the editor. A leading dot on
    // the next line continues the chain, even after a multiline lambda.
    if (token === "\n") {
      if (
        !stack.length &&
        /\)\s*$/.test(text.slice(0, match.index)) &&
        /^\s*[^.\s]/.test(text.slice(match.index + 1))
      ) {
        return match.index;
      }
      continue;
    }
    const opener = delimiters.get(token);
    if (opener) {
      if (stack.pop() !== opener) return;
    } else if (token !== ";") stack.push(token);
  }
}

// A model can echo all or just part of a run like "])". Only remove
// trailing closers that have no matching opener in the insertion.
export function tailOverlap(
  text: string,
  tail: string,
  left: string,
  tokens: Tokens = goTokens,
): number {
  const suffix = tail.trim();
  if (!suffix || !text) return 0;
  if (!/^[)\]}]+;?$/.test(suffix)) return text.endsWith(tail) ? tail.length : 0;
  const sharedSemicolon = suffix.endsWith(";") && text.endsWith(";");
  const code = sharedSemicolon ? text.slice(0, -1) : text;
  if (!delimiters.has(code.at(-1)!)) return 0;
  // Include the cursor line for a literal that starts before the insertion.
  // Open delimiters in the existing code don't belong to the generated text.
  const before = left.slice(left.lastIndexOf("\n") + 1);
  const stack: string[] = [];
  let unmatchedStart = -1;
  let unmatchedEnd = -1;
  let balancedEnd = -1;

  for (const match of scan(before + code, tokens)) {
    const token = match[0];
    const offset = match.index - before.length;
    if (offset < 0 || token.length !== 1) continue;
    const open = delimiters.get(token);
    if (!open) {
      stack.push(token);
    } else if (stack.length) {
      if (stack.pop() !== open) return 0;
      if (!stack.length) balancedEnd = offset + 1;
    } else {
      if (offset !== unmatchedEnd) unmatchedStart = offset;
      unmatchedEnd = offset + 1;
    }
  }

  // For outer(|); and a generated inner(x); keep the nested call intact.
  // Only the semicolon is already supplied by the editor.
  if (sharedSemicolon && balancedEnd === code.length) return 1;
  if (unmatchedEnd !== code.length) return 0;
  const maxOverlap = Math.min(text.length - unmatchedStart, suffix.length);
  for (let length = maxOverlap; length > 0; length--) {
    if (suffix.startsWith(text.slice(-length))) return length;
  }
  return 0;
}

// A generated line comment must not swallow a closing delimiter supplied by
// the editor. Ignore markers in literals and comments already at the cursor.
function protectClosingSyntax(text: string, before: string, tokens: Tokens, marker: string) {
  if (!text.includes(marker)) return text;

  const line = before + text;
  let commentStart = 0;
  let commentEnd = 0;
  for (const match of scan(line, tokens)) {
    if (match.index < before.length || !match[0].startsWith(marker)) continue;

    // Removing just the last comment can expose another one after trimEnd.
    if (!commentEnd || line.slice(commentEnd, match.index).trim()) commentStart = match.index;
    commentEnd = match.index + match[0].length;
  }
  if (commentEnd !== line.length) return text;
  return text.slice(0, commentStart - before.length).trimEnd();
}

// Preserve the editor's arguments, including when only the last part of
// a selector is missing. Keep a receiver like Factory() in Factory().Find.
export function selectorCompletion(before: string, tail: string, text: string, tokens: Tokens) {
  if (!/^\s*\(\s*[^)\s]/.test(tail)) return;
  const prefix = /\.([$\p{L}_][$\p{L}\p{N}_]*)?$/u.exec(before);
  if (!prefix) return;
  for (const match of scan(before, tokens)) {
    if (match.index + match[0].length > prefix.index) return;
  }

  const marker = tokens === pythonTokens ? "#" : "//";
  const code = protectClosingSyntax(text.trimEnd(), before, tokens, marker);
  const identifier = /^[$\p{L}_][$\p{L}\p{N}_]*$/u;
  if (identifier.test(code)) return { text: code, complete: false };

  let depth = 0;
  let start = 0;
  let nameEnd = 0;
  for (const match of scan(code, tokens)) {
    if (match[0] === "(") {
      if (depth === 0) {
        const name = code.slice(start, match.index).trimEnd();
        if (!identifier.test(name)) return;
        nameEnd = start + name.length;
      }
      depth++;
    }
    if (match[0] !== ")") continue;
    depth--;
    if (depth < 0) return;
    if (depth) continue;

    const end = match.index + 1;
    if (code[end] === ".") {
      start = end + 1;
      continue;
    }
    // A later chunk may still add another call to this chain.
    const rest = code.slice(end);
    if (!/^[ \t]*(?:;|\n|$)/.test(rest) && !rest.trimStart().startsWith(marker)) return;
    return { text: code.slice(0, nameEnd), complete: /[;\n]/.test(text.slice(end)) };
  }
}

// Removing an echoed delimiter can expose a comment on the preceding line.
// Conversely, a trailing comment may conceal a duplicated delimiter.
export function trimClosingSyntax(
  text: string,
  tail: string,
  left: string,
  tokens: Tokens = goTokens,
  overlapLength = tailOverlap,
) {
  if (!tail) return text;
  const marker = tokens === pythonTokens ? "#" : "//";
  if (!/^[ \t]*[)}\],;]/.test(tail) || !text.includes(marker)) {
    const overlap = overlapLength(text, tail, left, tokens);
    return overlap ? text.slice(0, -overlap).trimEnd() : text;
  }

  const before = left.slice(left.lastIndexOf("\n") + 1);
  const code = protectClosingSyntax(text, before, tokens, marker);
  let overlap = overlapLength(code, tail, left, tokens);
  if (!overlap && code !== text) {
    // In an inline body the editor may supply both ");" and a later "}".
    const closing = /^[ \t]*([)\]}]*;)(?=\s*})/.exec(tail)?.[1];
    if (closing) overlap = overlapLength(code, closing, left, tokens);
  }
  if (!overlap) return code;

  return protectClosingSyntax(code.slice(0, -overlap).trimEnd(), before, tokens, marker);
}
