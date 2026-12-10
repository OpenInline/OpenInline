// Experimental Markdown behavior for the benchmark only. The rule sees no reference text.
const { special } = require("../../out/fim");
function markdown({ left, right }, raw, guard = true) {
  const before = left.split("\n").at(-1);
  const tail = right.split(/\r?\n/)[0];
  let text = raw.split(special)[0].split(/\r?\n/)[0];
  let stop = raw !== text;
  if (!before.trim() && before && text.startsWith(before)) text = text.slice(before.length);
  const cut = (end) => {
    text = text.slice(0, end);
    stop = true;
  };
  // Complete a marker or delimiter without supplying another item.
  if (!before.trim() && /^\s+\S/.test(tail)) {
    const marker = text.match(/^\s*(?:\d+[.)]|[-*+>])(?=\s|$)/);
    if (marker) cut(marker[0].length);
  }
  if (
    before.trimStart().startsWith("|") &&
    /^\s*\|/.test(text) &&
    !tail.trim() &&
    !before.trimEnd().endsWith("|")
  )
    cut(text.indexOf("|") + 1);
  if (/[-*+] \[$/.test(before) && text.startsWith("]")) text = " " + text;
  if (
    /\S$/.test(before) &&
    /[\p{L}]$/u.test(before) &&
    /^\s*\p{L}/u.test(text) &&
    /^[\s.,;:!?)]/.test(tail)
  ) {
    const word = text.match(/^\p{L}+(?=[\s.,;:!?])/u);
    if (word) cut(word[0].length);
  }
  if (tail.trim()) {
    const overlap = tail === "." ? -1 : text.indexOf(tail);
    if (overlap > 0) cut(overlap);
    const delim = tail.match(/^[`\])}]/)?.[0];
    if (delim && text.indexOf(delim) > 0) cut(text.indexOf(delim));
  }
  // A complete sentence or line is enough. Keep decimals and inline paths intact.
  const end = text.match(/[.!?](?=\s|$)/);
  if (
    end &&
    !/^\s*\d+\.$/.test(text) &&
    (end.index + 1 < text.length ||
      /[!?]/.test(end[0]) ||
      !/[\d\w]/.test(text[end.index - 1] || ""))
  ) {
    cut(end.index + (/^[.!?]|^\s+\S/.test(tail) ? 0 : 1));
  }
  text = text.trimEnd();
  const suppressed = (reason) => ({ text: "", stop: true, reason });
  if (guard && text) {
    const source = left + "\n" + right;
    const fence = left.match(/^(?:```|~~~).*$/gm) || [];
    if (
      fence.length % 2 &&
      /^(?:```|~~~)(?:csv|tsv)/i.test(fence.at(-1)) &&
      !/^(?:`{1,3}|~{1,3})$/.test(text.trim())
    )
      return suppressed("data");
    if (/(?:https?:\/\/|www\.|\]\(|@\w)/i.test(text) && !source.includes(text.trim()))
      return suppressed("link");
    if (/\|/.test(before) && /\|\s*\S/.test(text)) return suppressed("table");
    if (/(\b[\p{L}]+(?:\s+[\p{L}]+){2,})\s+\1\b/iu.test(text)) return suppressed("repeat");
  }
  return { text, stop };
}
function finish(gap, raw, guard = true) {
  const result = markdown(gap, raw + "\n", guard);
  const before = gap.left.split("\n").at(-1);
  const tail = gap.right.split("\n")[0];
  if (guard && result.text) {
    const source = gap.left + "\n" + gap.right;
    const nums = (s) => s.match(/\d+(?:[.:]\d+)*(?:%|\b)/g) || [];
    const known = new Set(nums(source));
    const structural = /^\s*(?:#.*)?$/.test(before) && /^\d+[.)]?$/.test(result.text);
    if (!structural && nums(result.text).some((n) => !known.has(n)))
      return { text: "", reason: "number" };
    if (/\]\([^)]*$/.test(before) && /\)/.test(result.text + tail) && !before.endsWith("(#")) {
      const target = (before.split("](").at(-1) + result.text + tail).split(")")[0];
      if (!source.includes(target)) return { text: "", reason: "link" };
    }
  }
  return result;
}
module.exports = { markdown, finish };

// Exploratory alternative. Allow arithmetic and relative links, but decline
// new external destinations, account handles and additional CSV/TSV rows.
function narrow(gap, raw) {
  const result = finish(gap, raw, false);
  const source = gap.left + "\n" + gap.right;
  const fences = gap.left.match(/^(?:```|~~~).*$/gm) || [];
  if (
    fences.length % 2 &&
    /^(?:```|~~~)(?:csv|tsv)\b/i.test(fences.at(-1)) &&
    !/^(?:`{3,}|~{3,})$/.test(result.text.trim())
  )
    return { text: "", reason: "data" };
  const links = (s) => s.match(/(?:https?:\/\/|www\.)[^\s)`<>]+|@[\w.-]+/gi) || [];
  const known = new Set(links(source));
  const before = gap.left.split("\n").at(-1);
  const after = gap.right.split("\n")[0];
  if (links(before + result.text + after).some((link) => !known.has(link)))
    return { text: "", reason: "link" };
  return result;
}
module.exports.narrow = narrow;
