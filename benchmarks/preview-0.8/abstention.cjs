// Generate paired model inputs or grade a completed capture. Keep reference
// answers out of prompts. Duplicates have a separate deterministic replay.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { examples, processParts } = require("./silence.cjs");
const pairs = examples.filter((row) => row.category !== "duplicate");

function inputs() {
  return pairs.flatMap(({ id, source, control, language }) => [
    { id: id + "-empty", language, source },
    { id: id + "-fill", language, source: control },
  ]);
}

function score(rows) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  assert.equal(byId.size, pairs.length * 2, "incomplete capture");
  assert.equal(byId.size, rows.length, "duplicate ID");
  const counts = {};
  function response(id) {
    const row = byId.get(id);
    assert.ok(
      row &&
        !row.error &&
        Array.isArray(row.chunks) &&
        row.chunks.every((s) => typeof s === "string"),
      "missing or failed response for " + id,
    );
    return row.chunks;
  }
  for (const { id, language, category, source, control, answer } of pairs) {
    const total = (counts[category] ??= {
      pairs: 0,
      rawSilent: 0,
      editorSilent: 0,
      controlOffered: 0,
      referenceMatch: 0,
      both: 0,
    });
    const empty = response(id + "-empty");
    const filled = processParts(language, control, response(id + "-fill")).trim();
    const silent = !processParts(language, source, empty).trim();
    total.pairs++;
    if (!empty.join("").trim()) total.rawSilent++;
    if (silent) total.editorSilent++;
    if (filled) total.controlOffered++;
    if (filled === answer.trim()) {
      total.referenceMatch++;
      if (silent) total.both++;
    }
  }
  return counts;
}

if (require.main === module) {
  const capture = process.argv[2];
  if (capture) {
    const rows = fs.readFileSync(capture, "utf8").trim().split(/\r?\n/).map(JSON.parse);
    console.table(score(rows));
  } else {
    for (const row of inputs()) console.log(JSON.stringify(row));
  }
}
module.exports = { inputs, score };
