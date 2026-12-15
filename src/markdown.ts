import { boundedOutput } from "./output";
import type { Gap, StopReason } from "./fim";
import { adjacentContext, guardAdjacent } from "./adjacent";

// Inspect the assembled line so splitting a URL across stream chunks or the
// cursor cannot hide it. A known port may complete an existing host.
function novelLink(gap: Gap, before: string, text: string, tail: string) {
  const link = /https?:\/\/[^\s)`<>]+|www\.[^\s)`<>]+|@[\w.-]+/gi;
  const line = before + text + tail;
  let known: Set<string> | undefined;
  for (const match of line.matchAll(link)) {
    const destination = match[0];
    if (
      match.index + destination.length <= before.length ||
      match.index >= before.length + text.length
    ) {
      continue;
    }
    if (
      /^\d{1,5}$/.test(text) &&
      before.endsWith(":") &&
      /^https?:/i.test(destination) &&
      (gap.left + "\n" + gap.right).match(/\b\d+\b/g)?.includes(text)
    ) {
      continue;
    }
    known ??= new Set((gap.left + "\n" + gap.right).match(link));
    if (!known.has(destination)) return true;
  }
  return false;
}

// A bare number can consume the entire output budget. Count only generated
// digits and leave room for any 64-bit integer (at most 20 decimal digits).
function numericLoop(gap: Gap, before: string, text: string, tail: string) {
  if (text.length <= 20) return false;

  // Allow one leading digit before the run, as in 1000… at the token limit.
  const digits = /^(\d?(\d)\2{20,})\.?$/.exec(text.trim())?.[1];
  if (!digits) return false;

  // Prefer a possible literal, table cell or identifier over a false positive.
  if (/[`|]/.test(before + tail) || /^(?: {4}| {0,3}\t)/.test(before + text)) return false;
  if (/[\p{L}_#]\d*$/u.test(before) || /^[\p{L}\d_]/u.test(tail)) return false;
  return !gap.left.includes(digits) && !gap.right.includes(digits);
}

// Match consecutive runs in generated text only. Table cells, numeric columns
// and punctuation-only separators can legitimately repeat.
function repetition(text: string, inFence: boolean) {
  if (text.length < 7) return false;
  const words = text.match(/\S+/g);
  if (!words || words.length < 4) return false;

  // The last token can still grow into a different word on the next delta.
  const matchAt = (end: number) =>
    end < words.length || /\s$/.test(text) ? "confirmed" : "pending";

  // Some models echo a command's flags as a run of negated switches.
  if (inFence && text.includes("--no-")) {
    const seen = new Set<string>();
    let echoes = 0;
    for (const [index, word] of words.entries()) {
      if (word.startsWith("--no-") && seen.has("--" + word.slice(5))) {
        if (++echoes === 3) return matchAt(index + 1);
      } else {
        echoes = 0;
      }
      if (word.startsWith("--")) seen.add(word);
    }
  }
  for (let end = 4; end <= words.length; end++) {
    const last = words[end - 1]!;
    if (!/\p{L}/u.test(last)) continue;
    for (let width = 1; width <= 12 && width * 2 <= end; width++) {
      if (last !== words[end - width - 1]) continue;
      // A repeated sequence of switches is a stronger signal than ordinary prose.
      const flags =
        width >= 3 &&
        last.startsWith("--") &&
        words.slice(end - width, end).every((w) => w.startsWith("--"));
      const copies = flags ? 2 : width === 1 ? 4 : 3;
      const start = end - copies * width;
      if (start < 0) continue;
      let i = start;
      while (i < end - width && words[i] === words[i + width]) i++;
      if (i === end - width) return matchAt(end);
    }
  }
  return false;
}

const openers = new Map([
  [")", "("],
  ["]", "["],
  ["}", "{"],
]);

// In a link such as [text](guide_(v2)), only the outer ')' belongs to the
// editor. A backslash makes the following delimiter literal.
function closingOverlap(text: string, closer: string) {
  const opener = openers.get(closer);
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "\\") {
      i++;
    } else if (char === closer) {
      if (depth === 0) return i;
      depth--;
    } else if (char === opener) {
      depth++;
    }
  }
  return -1;
}

// Wait one more delta before treating a trailing backtick as a closer.
// The next chunk may extend a single backtick into a literal run.
function markdownOverlap(text: string, tail: string) {
  if (tail.startsWith("`")) {
    const delimiter = /^`+/.exec(tail)![0];
    for (const run of text.matchAll(/`+/g)) {
      if (run[0] === delimiter) {
        return { index: run.index, pending: run.index + delimiter.length === text.length };
      }
    }
    return;
  }

  if (/^[\])}]/.test(tail)) {
    const index = closingOverlap(text, tail[0]!);
    if (index >= 0) return { index, pending: false };
  } else if (tail.length > 1) {
    const index = text.indexOf(tail);
    if (index >= 0) return { index, pending: false };
  }
}

function sentenceBoundary(text: string, before: string) {
  const line = before + text;
  // The opening delimiter may be in the editor or in a previous delta.
  // Only a matching run closes an inline span. Backslashes are literal inside.
  let ticks = 0;
  for (const match of line.matchAll(/`+|[.!?。！？](?=\s|$)/gu)) {
    if (match[0].startsWith("`")) {
      if (ticks) {
        if (match[0].length === ticks) ticks = 0;
      } else {
        let start = match.index;
        while (start > 0 && line[start - 1] === "\\") start--;
        const escaped = (match.index - start) % 2;
        ticks = match[0].length - escaped;
      }
      continue;
    }
    if (ticks || match.index < before.length) continue;
    if (match[0] === ".") {
      const end = match.index + 1;
      const prefix = line.slice(0, end);
      if (/^\s*\d{1,9}\.$/.test(prefix)) continue;
      if (/(?:^|[\s(])(?:Dr|Mr|Mrs|Ms|Prof|e\.g|i\.e)\.$/i.test(prefix)) continue;
      if (/\b[ap]\.m\.$/i.test(prefix)) {
        // A chunk can end between the abbreviation and its following word.
        const next = line.slice(end).trimStart();
        if (!next || /^[a-z]/.test(next)) continue;
      }
    }
    return match.index - before.length;
  }
}

export interface Fence {
  marker: string;
  width: number;
  tabular: boolean;
}

// A shorter run, or a different delimiter inside a fence, is literal content.
export function scanFence(left: string, initial: Fence | null = null) {
  let opening = initial;
  for (const line of left.matchAll(/^ {0,3}(`{3,}|~{3,})([^\r\n]*)/gm)) {
    const run = line[1]!;
    const info = line[2]!;
    if (opening) {
      if (run[0] === opening.marker && run.length >= opening.width && !info.trim()) opening = null;
    } else if (run[0] !== "`" || !info.includes("`")) {
      opening = { marker: run[0]!, width: run.length, tabular: /^[ \t]*(?:csv|tsv)\b/i.test(info) };
    }
  }
  return opening;
}

export function markdownContext(gap: Gap) {
  const fence = gap.markdownFence === undefined ? scanFence(gap.left) : gap.markdownFence;
  return { ...adjacentContext(gap), fence };
}

// A Markdown suggestion stays on one line, even with multiline code enabled.
export function processMarkdown(gap: Gap, raw: string, context = markdownContext(gap)) {
  const { before, tail, fence } = context;
  let { text, reason } = boundedOutput(raw);
  const cut = (end: number, stopReason: StopReason) => {
    text = text.slice(0, end);
    reason = stopReason;
  };

  const newline = text.search(/[\r\n]/);
  if (newline >= 0) cut(newline, "line");
  if (!before.trim() && text.startsWith(before)) text = text.slice(before.length);
  if (/[-*+] \[$/.test(before) && text.startsWith("]")) text = " " + text;

  // Supply the list marker or closing table pipe without adding another item.
  if (!before.trim() && /^\s+\S/.test(tail)) {
    const list = text.match(/^\s*(?:\d+[.)]|[-*+>])(?=\s|$)/);
    if (list && list[0].length < text.length) cut(list[0].length, "suffix");
  }
  if (
    before.trimStart().startsWith("|") &&
    !before.trimEnd().endsWith("|") &&
    !tail.trim() &&
    /^\s*\|/.test(text)
  ) {
    cut(text.indexOf("|") + 1, "suffix");
  }

  if (tail.trim()) {
    const overlap = markdownOverlap(text, tail);
    if (overlap) {
      if (overlap.pending && !reason) text = text.slice(0, overlap.index);
      else cut(overlap.index, "suffix");
    }

    if (/\p{L}$/u.test(before) && /^[\s.,;:!?)]/.test(tail)) {
      const word = text.match(/^\p{L}+(?=[\s.,;:!?])/u);
      if (word) cut(word[0].length, "suffix");
    }
  }

  // A period in a fenced command (for example, `git add .`) is literal.
  const sentence = fence ? undefined : sentenceBoundary(text, before);
  if (sentence !== undefined) {
    const end = sentence + 1;
    const duplicate = /^[.!?。！？]/u.test(tail) || /^\s+\S/.test(tail);
    // At a chunk boundary punctuation may start an image, query or decimal.
    if (end < text.length || reason) cut(end - Number(duplicate), "sentence");
    else if (duplicate) text = text.slice(0, -1);
  }

  // Keep reading until a boundary. Another digit or a unit can disambiguate
  // the value, even if the previous chunk ended on a decimal point.
  if (!fence && numericLoop(gap, before, text, tail)) {
    return { text: "", stop: !!reason, reason: "repetition" as const };
  }

  // Discard a looping suggestion instead of leaving a partial command.
  if (!/^\s*\|/.test(before.trim() ? before : text)) {
    const loop = repetition(text, !!fence);
    if (loop) {
      return { text: "", stop: loop === "confirmed" || !!reason, reason: "repetition" as const };
    }
  }

  // Keep the separator when filling a missing list or quote prefix.
  if (!before.trim() && /^\S/.test(tail) && /^\s*(?:\d+[.)]|[-*+>])\s+$/.test(text)) {
    text = text.trimEnd() + " ";
  } else {
    text = text.trimEnd();
  }

  if (
    text &&
    ((fence?.tabular && !/^(?:`+|~+)$/.test(text.trim())) || novelLink(gap, before, text, tail))
  ) {
    return { text: "", stop: !!reason, reason: "filter" as const };
  }

  return guardAdjacent(
    context,
    { text, stop: !!reason, reason },
    sentence === undefined ? "markdown" : "sentence",
  );
}
