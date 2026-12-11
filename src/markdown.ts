import { special, type Gap, type StopReason } from "./fim";
import { guardAdjacent } from "./adjacent";

// Inspect the assembled line so splitting a URL across stream chunks or the
// cursor cannot hide it. A known port may complete an existing host.
function novelLink(gap: Gap, before: string, text: string, tail: string) {
  const link = /https?:\/\/[^\s)`<>]+|www\.[^\s)`<>]+|@[\w.-]+/gi;
  const line = before + text + tail;
  let known: Set<string> | undefined;
  for (const m of line.matchAll(link)) {
    if (m.index + m[0].length <= before.length || m.index >= before.length + text.length) continue;
    if (
      /^\d{1,5}$/.test(text) &&
      before.endsWith(":") &&
      /^https?:/i.test(m[0]) &&
      (gap.left + "\n" + gap.right).match(/\b\d+\b/g)?.includes(text)
    )
      continue;
    known ??= new Set((gap.left + "\n" + gap.right).match(link));
    if (!known.has(m[0])) return true;
  }
  return false;
}

// Match consecutive runs in generated text only. Table cells, numeric columns
// and punctuation-only separators can legitimately repeat.
function repetition(text: string, inFence: boolean) {
  if (text.length < 7) return false;
  const words = text.match(/\S+/g);
  if (!words || words.length < 4) return false;
  // Some models echo a command's flags as a run of negated switches.
  if (inFence && text.includes("--no-")) {
    const seen = new Set<string>();
    let echoes = 0;
    for (const word of words) {
      if (word.startsWith("--no-") && seen.has("--" + word.slice(5))) {
        if (++echoes === 3) return true;
      } else echoes = 0;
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
      if (i === end - width) return true;
    }
  }
  return false;
}

function sentenceBoundary(text: string, before: string) {
  const line = before + text;
  for (const match of text.matchAll(/[.!?。！？](?=\s|$)/gu)) {
    if (match[0] === ".") {
      const end = before.length + match.index + 1;
      const prefix = line.slice(0, end);
      if (/^\s*\d{1,9}\.$/.test(prefix)) continue;
      if (/(?:^|\s)(?:Dr|Mr|Mrs|Ms|Prof|e\.g|i\.e)\.$/i.test(prefix)) continue;
      if (/\b[ap]\.m\.$/i.test(prefix)) {
        // A chunk can end between the abbreviation and its following word.
        const next = line.slice(end).trimStart();
        if (!next || /^[a-z]/.test(next)) continue;
      }
    }
    return match.index;
  }
}

// A shorter run, or a different delimiter inside a fence, is literal content.
function openFence(left: string) {
  let opening: RegExpMatchArray | undefined;
  for (const line of left.matchAll(/^ {0,3}(`{3,}|~{3,})([^\r\n]*)/gm)) {
    const run = line[1]!;
    const info = line[2]!;
    if (opening) {
      if (run.startsWith(opening[1]!) && !info.trim()) opening = undefined;
    } else if (run[0] !== "`" || !info.includes("`")) opening = line;
  }
  return opening?.[0];
}

// A Markdown suggestion stays on one line, even with multiline code enabled.
export function processMarkdown(gap: Gap, raw: string) {
  const before = gap.left.slice(gap.left.lastIndexOf("\n") + 1);
  const tail = gap.right.split(/\r?\n/, 1)[0]!;
  const marker = raw.search(special);
  let reason: StopReason | undefined =
    marker >= 0 ? "marker" : raw.length > 4096 ? "limit" : undefined;
  let text = raw.slice(0, marker >= 0 ? marker : 4096);
  const cut = (end: number, why: StopReason) => {
    text = text.slice(0, end);
    reason = why;
  };
  const newline = text.search(/[\r\n]/);
  if (newline >= 0) cut(newline, "line");
  if (!before.trim() && text.startsWith(before)) text = text.slice(before.length);
  if (/[-*+] \[$/.test(before) && text.startsWith("]")) text = " " + text;

  // Supply the list marker or closing table pipe without adding another item.
  if (!before.trim() && /^\s+\S/.test(tail)) {
    const list = text.match(/^\s*(?:\d+[.)]|[-*+>])(?=\s|$)/);
    if (list) cut(list[0].length, "suffix");
  }
  if (
    before.trimStart().startsWith("|") &&
    !before.trimEnd().endsWith("|") &&
    !tail.trim() &&
    /^\s*\|/.test(text)
  )
    cut(text.indexOf("|") + 1, "suffix");

  if (tail.trim()) {
    const overlap = text.indexOf(tail);
    if (overlap >= 0 && tail.length > 1) cut(overlap, "suffix");
    if (/^[`\])}]/.test(tail)) {
      const end = text.indexOf(tail[0]!);
      if (end >= 0) cut(end, "suffix");
    }
    if (/\p{L}$/u.test(before) && /^[\s.,;:!?)]/.test(tail)) {
      const word = text.match(/^\p{L}+(?=[\s.,;:!?])/u);
      if (word) cut(word[0].length, "suffix");
    }
  }

  // A period in a fenced command (for example, `git add .`) is literal.
  const fence = openFence(gap.left);
  const sentence = fence ? undefined : sentenceBoundary(text, before);
  if (sentence !== undefined) {
    const end = sentence + 1;
    const duplicate = /^[.!?。！？]/u.test(tail) || /^\s+\S/.test(tail);
    if (end < text.length || text[sentence] !== ".") cut(end - Number(duplicate), "sentence");
    // A final period may still be part of a decimal, domain or path.
    else if (duplicate) text = text.slice(0, -1);
  }
  // Discard a looping suggestion instead of leaving a partial command.
  if (!/^\s*\|/.test(before.trim() ? before : text) && repetition(text, !!fence))
    return { text: "", stop: true, reason: "repetition" as const };
  // Keep the separator when filling a missing list or quote prefix.
  if (!before.trim() && /^\S/.test(tail) && /^\s*(?:\d+[.)]|[-*+>])\s+$/.test(text))
    text = text.trimEnd() + " ";
  else text = text.trimEnd();
  if (
    text &&
    ((fence &&
      /^\s*(?:`{3,}|~{3,})[ \t]*(?:csv|tsv)\b/i.test(fence) &&
      !/^(?:`+|~+)$/.test(text.trim())) ||
      novelLink(gap, before, text, tail))
  )
    text = "";
  return guardAdjacent(
    gap,
    { text, stop: !!reason, reason },
    sentence === undefined ? "markdown" : "sentence",
  );
}
