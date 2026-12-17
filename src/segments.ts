import { goTokens, javaTokens, jsTokens, pythonTokens } from "./syntax";
import { rustTokens } from "./rust";
import type { Rules } from "./languages";

const patterns = {
  go: goTokens,
  java: javaTokens,
  javascript: jsTokens,
  typescript: jsTokens,
  python: pythonTokens,
  rust: rustTokens,
};

export function segments(
  language: Exclude<Rules, "generic">,
  before: string,
  text: string,
): number[] {
  if (language === "markdown") {
    // Avoid splitting inline code, links and table cells.
    if (/[`|\[\]]/.test(text)) return [text.length];
    const stops = [];
    for (const match of text.matchAll(/[.!?;,:] +/g)) {
      const end = match.index + match[0].length;
      if (end < text.length) stops.push(end);
    }
    return [...stops, text.length];
  }
  return codeSegments(before, text, patterns[language]);
}

// Short lines already make useful steps. Only subdivide longer expressions,
// and keep block headers and signatures together regardless of their length.
const minExpressionLength = 24;
const header = /^\s*(?:if|else|for|while|switch|case|match|catch|with|try|async|elif)\b|[{:]\s*$/;
const signature = /^\s*(?:func|type|def|class|fn|function|interface)\b/;

// Freeze offsets in the original suggestion. Scan tokens across the whole
// insertion so a call inside a multiline comment or string stays plain text.
function codeSegments(before: string, text: string, syntax: RegExp | typeof rustTokens): number[] {
  // The opening quote or comment marker can precede the cursor.
  const source = before + text;
  const tokens =
    syntax instanceof RegExp
      ? source.matchAll(new RegExp(syntax.source + "|,", "g"))
      : syntax(source, true);
  let token = tokens.next();
  const multiline = text.includes("\n");
  const stops: number[] = [];
  let start = 0;

  // Consume the following indentation with the end of each line. Otherwise
  // VS Code may treat Tab as indentation instead of accepting the remainder.
  for (const boundary of text.matchAll(/\n[ \t]*|$/g)) {
    if (start === text.length) break;
    const punctuation: number[] = [];
    while (!token.done && token.value.index < before.length + boundary.index) {
      const index = token.value.index - before.length;
      if (index >= start && token.value[0].length === 1) punctuation.push(index - start);
      token = tokens.next();
    }

    const line = text.slice(start, boundary.index);
    const prefix = start === 0 ? before : "";
    const statement = prefix + line;
    if (
      !signature.test(statement) &&
      (!multiline || (line.trim().length >= minExpressionLength && !header.test(statement)))
    ) {
      for (const offset of expressionStops(prefix, line, punctuation)) {
        stops.push(start + offset);
      }
    }

    start = boundary.index + boundary[0].length;
    stops.push(start);
  }
  return stops;
}

function expressionStops(before: string, text: string, punctuation: number[]): number[] {
  const stops: number[] = [];
  const chain: number[] = [];
  // A leading argument may itself be a call. Keep its nested arguments together.
  const insideCall = /[(,]\s*$/.test(before);
  let depth = insideCall ? 1 : 0;
  let inCall = insideCall;
  for (const i of punctuation) {
    const symbol = text[i]!;
    if (symbol === ",") {
      if (depth !== 1 || !inCall) continue;
      let end = i + 1;
      while (text[end] === " ") end++;
      // VS Code may consume a whole punctuation run in one native word edit.
      if (end < text.length && (end > i + 1 || /\w/.test(text[end]!))) stops.push(end);
    } else if ("([{".includes(symbol)) {
      if (depth === 0) {
        inCall = symbol === "(" && /\w/.test(text[i - 1] ?? before.at(-1) ?? "");
        if (inCall && /\w/.test(text[i + 1] ?? "")) stops.push(i + 1);
      }
      depth++;
    } else if (")]}".includes(symbol)) {
      depth--;
      // In a method chain, accept a complete call through the following dot.
      if (depth === 0 && text[i + 1] === "." && /[a-zA-Z_]/.test(text[i + 2] ?? "")) {
        chain.push(i + 2);
      }
    }
  }

  return chain.length ? chain : stops;
}
