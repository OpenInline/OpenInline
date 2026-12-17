import type { Gap } from "./fim";
import { goTokens } from "./syntax";

const declaration =
  /^(func|type)\s+(?:\((?:\w+\s+)?\*?(\w+)(?:\[[^\]\n]+\])?\)\s+)?([\p{L}_][\p{L}\p{N}_]*)(?=\s|\(|\[|=|$)/u;
const statement =
  /^(?:if|for|switch|return|defer|select|go|break|continue|fallthrough|case|else|goto)\b|^[\w.]+(?:[ \t]*,[ \t]*\w+)*[ \t]*:=|^[\w.]+[ \t]*(?:\+\+|--)/;

function declarationKey(text: string) {
  const match = declaration.exec(text);
  if (!match) return;
  const [, kind, receiver, name] = match;
  if (name === "_" || (kind === "func" && name === "init" && !receiver)) return;
  return (receiver ?? "") + "." + name;
}

// Only classify a scope when we have a complete prefix. Remove literals and
// comments before counting braces, including multiline raw strings and tags.
function inspect(source: string) {
  let open = false;
  const code = source.replace(goTokens, (token, index: number) => {
    if ("()[]{}".includes(token)) return token;
    if (index + token.length === source.length) {
      open =
        (token.startsWith("/*") && !token.endsWith("*/")) ||
        (token.startsWith("`") && (token.length === 1 || !token.endsWith("`")));
    }
    return token.startsWith("/") ? " " : "x";
  });
  if (open || !/^package\s+[\p{L}_]/u.test(code.trimStart())) return;

  const names = new Set<string>();
  const stack: string[] = [];
  let closedFunction = false;
  let signature = false;
  for (const row of code.split("\n")) {
    const line = row.trim();
    if (!line) continue;
    if (!stack.length) {
      closedFunction = false;
      signature = /^func\s/.test(line);
      const key = declarationKey(line);
      if (key) names.add(key);
    }
    for (const match of line.matchAll(/[(){}\[\]]/g)) {
      const symbol = match[0];
      if ("({[".includes(symbol)) {
        let kind = symbol;
        if (
          symbol === "{" &&
          /\bstruct\s*$/.test(line.slice(Math.max(0, match.index - 32), match.index))
        )
          kind = "struct";
        else if (symbol === "{" && !stack.length && signature) kind = "function";
        else if (symbol === "(" && /^import\s*\(/.test(line)) kind = "import";
        stack.push(kind);
      } else {
        const kind = stack.pop();
        if (!kind) return;
        const expected = kind === "import" || kind === "(" ? ")" : kind === "[" ? "]" : "}";
        if (symbol !== expected) return;
        if (!stack.length) closedFunction = kind === "function";
      }
    }
  }
  // A call on a new line can continue a package-level initializer.
  if (!stack.length && /[=,+*/|&.%-]$/.test(code.trimEnd())) return;
  return { names, scope: stack.at(-1) ?? "package", closedFunction };
}

// Resolve the longer local prefix only for a plausible declaration or
// statement. Never widen the context sent to the completion server.
export function quietGoEnd(gap: Gap, prefix = () => gap.left) {
  if (gap.right.trim() || !/}\s*\n[ \t]*$/.test(gap.left)) return false;
  const site = inspect(prefix());
  return site?.scope === "package" && site.closedFunction;
}

// Validate the completed cursor line, including the start of a declaration
// that the developer already typed. Local declarations may shadow package names.
export function invalidGoOffer(gap: Gap, suggestion: string, prefix = () => gap.left) {
  const start = gap.left.lastIndexOf("\n") + 1;
  const text = (gap.left.slice(start) + suggestion)
    .trimStart()
    .replace(/^(?:\/\/[^\n]*\n[ \t]*)+/, "");
  if (!text || !start) return false;
  // At "func Re|File", inserting "ad" declares ReadFile, not Read.
  const suffix = /^[\p{L}\p{N}_]+/u.exec(gap.right)?.[0] ?? "";
  const name = declarationKey(text + suffix);
  const invalid =
    statement.test(text) || /^(?!(?:type|var|const|func|import)\b)[\w.]+\s*\(/.test(text);
  if (!name && !invalid && !/^(?:func|type|package|var|const|import)\b/.test(text)) return false;
  const source = prefix();
  const site = inspect(source.slice(0, source.lastIndexOf("\n") + 1));
  if (!site) return false;
  if (site.scope === "package") {
    if (invalid || /^package\b/.test(text)) return true;
    if (!name) return false;
    if (site.names.has(name)) return true;
    const next = gap.right.indexOf("\n");
    return next >= 0 && !!inspect("package local\n" + gap.right.slice(next + 1))?.names.has(name);
  }
  if (site.scope === "import")
    return invalid || /^(?:func|type|package|var|const|import)\b/.test(text);
  if (site.scope === "struct") return invalid || /^(?:type|package|var|const|import)\b/.test(text);
  return false;
}
