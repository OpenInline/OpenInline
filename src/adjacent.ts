import { clipOutput, outputLimit } from "./output";
import type { Gap, StopReason } from "./fim";

// Compare the insertion as it will appear in the document, including text
// already typed on the cursor line. Indentation and internal whitespace matter.
function adjacentCopy(gap: Gap, text: string, kind: "code" | "markdown" | "sentence") {
  if (!text) return;
  const start = gap.left.lastIndexOf("\n");
  const end = gap.right.indexOf("\n");
  if (start < 0 && end < 0) return;
  const tail = end < 0 ? gap.right : gap.right.slice(0, end).replace(/\r$/, "");
  const candidate = (gap.left.slice(start + 1) + text + tail)
    .replace(/^(?:[ \t]*\n)+/, "")
    .trimEnd();
  if (!/\p{L}/u.test(candidate)) return;
  if (kind !== "code" && /^\s*(?:\||`{3,}|~{3,})/.test(candidate)) return;
  if (
    kind === "code" &&
    /^\s*(?:pass|break|continue|return|end|else|finally|try|default)\s*[:;{]?$/.test(candidate)
  )
    return;
  const previous = start < 0 ? "" : gap.left.slice(0, start).trimEnd().replace(/\r\n/g, "\n");
  const next =
    end < 0
      ? ""
      : gap.right
          .slice(end + 1)
          .replace(/\r\n/g, "\n")
          .replace(/^(?:[ \t]*\n)+/, "");

  function matches(block: string) {
    if (previous.endsWith(block)) {
      const from = previous.length - block.length;
      if (from === 0 || previous[from - 1] === "\n") return "repetition" as const;
    }
    if (next.startsWith(block) && /^[ \t]*(?:\n|$)/.test(next.slice(block.length)))
      return "suffix" as const;
  }
  const exact = matches(candidate);
  if (exact) return exact;

  // Markdown may stop at the first sentence of a copied paragraph before the
  // server sends its remaining sentences. Compare at a sentence boundary.
  if (kind === "sentence" && /[.!?。！？]$/u.test(candidate)) {
    const startsParagraph = (line: string) =>
      line.startsWith(candidate) && /^[ \t]/.test(line.slice(candidate.length));
    if (startsParagraph(previous.slice(previous.lastIndexOf("\n") + 1))) return "repetition";
    if (startsParagraph(next)) return "suffix";
  }

  // Some servers append a second statement after a copied block in one event.
  // Only check at a sibling statement: a new body, chained call or else branch
  // can still distinguish two blocks that started with identical lines.
  const newline = candidate.indexOf("\n");
  if (newline < 0) return;
  const indent = /^[ \t]*/.exec(candidate)![0];
  for (const line of candidate.matchAll(/\n([ \t]*)(\S[^\n]*)/g)) {
    if (line[1] !== indent || !/^(?:[\p{L}_]|\/\/|#)/u.test(line[2]!)) continue;
    if (/^(?:else|elif|except|finally|catch|while)\b/.test(line[2]!)) continue;
    const block = candidate.slice(0, line.index).trimEnd();
    if (
      !/[;})]$|(?:^|\n)[ \t]*end$/.test(block) &&
      !(block.includes("\n") && candidate.slice(0, newline).trimEnd().endsWith(":"))
    )
      continue;
    const copy = matches(block);
    if (copy) return copy;
  }
}

type Result = { text: string; stop: boolean; reason: StopReason | undefined };
export function guardAdjacent(
  gap: Gap,
  result: Result,
  kind: "code" | "markdown" | "sentence",
): Result {
  // Restoring a missing separator can add a character after the raw limit.
  if (result.text.length > outputLimit)
    result = { text: clipOutput(result.text), stop: true, reason: "limit" };
  const copy = adjacentCopy(gap, result.text, kind);
  // A later chunk can extend an identical line into a different statement.
  return copy ? { text: "", stop: result.stop, reason: copy } : result;
}
