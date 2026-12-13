// Only replay local captures. Never emit prompts, file names or model text.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

function replay(append, chunks) {
  let text = "",
    seen = 0;
  for (const [ms, delta] of chunks) {
    assert.ok(typeof delta === "string" && Number.isFinite(ms) && ms >= seen);
    const output = append(delta);
    text = output.text;
    seen = ms;
    if (output.stop) break;
  }
  return { text, seen };
}

function compare(previous, current, mode, samples) {
  const result = {
    mode,
    changed: 0,
    lostExact: 0,
    gainedExact: 0,
    suppressed: 0,
    newOffers: 0,
    shortenedExactMultiline: 0,
    removedTrailingLines: 0,
    earlier: 0,
    earlierMs: 0,
  };
  for (const { gap, chunks, answer } of samples) {
    const base = replay(previous.completionStream(gap, "auto", "go"), chunks);
    const selected =
      mode === "returns"
        ? /^\s*return\b/.test(gap.left.split("\n").at(-1))
          ? "adaptive"
          : "auto"
        : mode;
    const next = replay(current.completionStream(gap, selected, "go"), chunks);
    if (base.text !== next.text) result.changed++;
    const matches = (text) => text.trim() === answer.trim();
    if (matches(base.text) && !matches(next.text)) result.lostExact++;
    if (!matches(base.text) && matches(next.text)) result.gainedExact++;
    if (base.text.trim() && !next.text.trim()) result.suppressed++;
    if (!base.text.trim() && next.text.trim()) result.newOffers++;
    if (matches(base.text) && answer.trim().includes("\n") && next.text.length < base.text.length) {
      result.shortenedExactMultiline++;
    }
    if (matches(next.text) && base.text.trim().startsWith(answer.trim() + "\n")) {
      result.removedTrailingLines++;
    }
    if (next.seen < base.seen) {
      result.earlier++;
      result.earlierMs += base.seen - next.seen;
    }
  }
  result.earlierMs = Math.round(result.earlierMs);
  return result;
}

// Estimate prompt size only. A changed prompt needs fresh inference for scoring.
function contextFor(gap) {
  const line = gap.left.slice(gap.left.lastIndexOf("\n") + 1);
  if (/^\s*(?:func|type|import|package|const|var)\b/.test(line)) return "responsive";
  return /(?:\w\.|[=(,+*/]|\breturn)\s*[\w.]*$/.test(line) ? "compact" : "responsive";
}

function markdown(previous, current, folder) {
  const prompts = require(path.resolve(folder, "prompts.json"));
  const byId = new Map(prompts.map((row) => [row.id, row.source]));
  const records = fs
    .readFileSync(path.join(folder, "results.jsonl"), "utf8")
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse)
    .filter((row) => row.id !== undefined);
  assert.equal(records.length, prompts.length);
  const totals = { cases: 0, changed: 0, suppressed: 0, earlierChunks: 0 };
  for (const row of records) {
    const [left, right] = byId.get(row.id).split("<gap>");
    assert.ok(byId.delete(row.id));
    const parts = row.chunks.map((text, i) => [i + 1, text]);
    const run = (impl) => replay(impl.completionStream({ left, right }, "auto", "markdown"), parts);
    const a = run(previous),
      b = run(current);
    totals.cases++;
    if (a.text !== b.text) totals.changed++;
    if (a.text && !b.text) totals.suppressed++;
    totals.earlierChunks += Math.max(0, a.seen - b.seen);
  }
  return totals;
}

function main([baseline, folder, language]) {
  const previous = require(path.resolve(baseline, "out/completion.js"));
  const current = require("../../out/completion");
  if (language === "markdown")
    return console.log(JSON.stringify(markdown(previous, current, folder)));
  const { windowFor, promptFor } = require("../../out/fim");
  const source = require(path.resolve(folder, "heldout.json"));
  const records = fs
    .readFileSync(path.join(folder, "predictions.jsonl"), "utf8")
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse);
  const byId = new Map(records.map((row) => [row.id, row]));
  assert.equal(source.length, records.length);
  assert.equal(byId.size, records.length);
  const sizes = { baseline: 0, adaptive: 0, shortened: 0 };
  const samples = [];
  for (const row of source) {
    const record = byId.get(row.id);
    assert.ok(record);
    if (record.error) continue;
    const gap = windowFor(row, "responsive");
    const bytes = (view) => Buffer.byteLength(promptFor(view, "qwen", [], row.file));
    assert.equal(bytes(gap), record.bytes, "check prompt compatibility for gap " + row.id);
    const alternative = windowFor(row, contextFor(row));
    sizes.baseline += record.bytes;
    sizes.adaptive += bytes(alternative);
    if (bytes(alternative) < record.bytes) sizes.shortened++;
    samples.push({ gap, answer: row.answer, chunks: record.chunks });
  }
  console.log(
    JSON.stringify({
      cases: samples.length,
      skipped: records.length - samples.length,
      sizes,
      results: ["auto", "adaptive", "returns", "singleLine"].map((mode) =>
        compare(previous, current, mode, samples),
      ),
    }),
  );
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { compare, contextFor };
