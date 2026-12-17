import { clipOutput, outputLimit } from "./output";
import type { Gap, StopReason } from "./fim";

// The surrounding document is fixed for the lifetime of one generation.
export function adjacentContext(gap: Gap) {
  const start = gap.left.lastIndexOf("\n");
  const end = gap.right.indexOf("\n");
  const before = gap.left.slice(start + 1);
  const tail = end < 0 ? gap.right : gap.right.slice(0, end).replace(/\r$/, "");
  const previous = start < 0 ? "" : gap.left.slice(0, start).trimEnd().replace(/\r\n/g, "\n");
  const next =
    end < 0
      ? ""
      : gap.right
          .slice(end + 1)
          .replace(/\r\n/g, "\n")
          .replace(/^(?:[ \t]*\n)+/, "");

  return { before, tail, previous, next };
}

type Adjacent = ReturnType<typeof adjacentContext>;
type Kind = "code" | "markdown" | "sentence";

// Compare the insertion as it will appear in the document, including text
// already typed on the cursor line. Indentation and internal whitespace matter.
function adjacentCopy({ before, tail, previous, next }: Adjacent, text: string, kind: Kind) {
  if (!text || (!previous && !next)) return;

  const candidate = (before + text + tail).replace(/^(?:[ \t]*\n)+/, "").trimEnd();
  if (!/\p{L}/u.test(candidate)) return;
  if (kind !== "code" && /^\s*(?:\||`{3,}|~{3,})/.test(candidate)) return;
  if (
    kind === "code" &&
    /^\s*(?:pass|break|continue|return|end|else|finally|try|default)\s*[:;{]?$/.test(candidate)
  ) {
    return;
  }

  function matches(block: string) {
    if (previous.endsWith(block)) {
      const from = previous.length - block.length;
      if (from === 0 || previous[from - 1] === "\n") return "repetition" as const;
    }
    if (next.startsWith(block) && /^[ \t]*(?:\n|$)/.test(next.slice(block.length))) {
      return "suffix" as const;
    }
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

  // Every possible copied block starts with this line. If neither side
  // contains it, avoid revisiting every sibling on each new stream delta.
  const first = candidate.slice(0, newline).trimEnd();
  if (!previous.includes(first) && !next.startsWith(first)) return;

  const indent = /^[ \t]*/.exec(candidate)![0];
  for (const line of candidate.matchAll(/\n([ \t]*)(\S[^\n]*)/g)) {
    if (line[1] !== indent || !/^(?:[\p{L}_]|\/\/|#)/u.test(line[2]!)) continue;
    if (/^(?:else|elif|except|finally|catch|while)\b/.test(line[2]!)) continue;

    const block = candidate.slice(0, line.index).trimEnd();
    const endsWithKeyword = block.endsWith("end") && /(?:^|\n)[ \t]*end$/.test(block);
    const hasSuite = first.endsWith(":") && block.includes("\n");
    if (!/[;})]$/.test(block) && !endsWithKeyword && !hasSuite) continue;

    const copy = matches(block);
    if (copy) return copy;
  }
}

type Result = { text: string; stop: boolean; reason: StopReason | undefined };

export function guardAdjacent(context: Adjacent, result: Result, kind: Kind): Result {
  // Restoring a missing separator can add a character after the raw limit.
  if (result.text.length > outputLimit) {
    result = { text: clipOutput(result.text), stop: true, reason: "limit" };
  }

  const copy = adjacentCopy(context, result.text, kind);
  // A later chunk can extend an identical line into a different statement.
  return copy ? { text: "", stop: result.stop, reason: copy } : result;
}

// A token limit may cut off a copy before its closing brace. Only decide
// once generation ends, so matching beginnings can still diverge.
export function unfinishedCopy(gap: Gap, insertion: string) {
  if (insertion.length < 80 || !insertion.includes("\n")) return;
  const { before, tail, previous, next } = adjacentContext(gap);
  if (tail.trim()) return;
  const block = (before + insertion).replace(/^(?:[ \t]*\n)+/, "").trimEnd();
  if (!block.includes("{") || block.endsWith("}") || block.split("\n", 4).length < 4) return;
  if (next.startsWith(block)) return "suffix";
  const at = previous.lastIndexOf(block);
  if (at >= 0 && (at === 0 || previous[at - 1] === "\n") && previous.endsWith("}")) {
    const rest = previous.slice(at + block.length);
    if (!/\n[ \t]*}\s*\n\S/.test(rest)) return "repetition";
  }
}
