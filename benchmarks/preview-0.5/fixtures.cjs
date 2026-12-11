const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const frozen = require("../heldout/behavior/correctness-v1.json");

function goCases(file, all = false) {
  const go = JSON.parse(fs.readFileSync(file, "utf8"));
  if (go.length !== 512 || go.some((r, i) => r.id !== i))
    throw Error("Expected ordered public Go fixtures");
  for (const { id, gap_sha256 } of frozen) {
    const { left, answer, right } = go[id];
    if (
      createHash("sha256")
        .update(JSON.stringify([left, answer, right]))
        .digest("hex") !== gap_sha256
    )
      throw Error("Frozen Go fixture mismatch at " + id);
  }
  const ids = new Set(frozen.map((row) => row.id));
  return go
    .filter((row) => all || ids.has(row.id))
    .map((row) => ({ ...row, lang: "go", file: path.basename(row.file) }));
}

function markdownCases() {
  const scores = fs.readFileSync(path.join(__dirname, "../markdown/model-comparison.tsv"), "utf8");
  const ids = new Set(
    scores
      .trimEnd()
      .split("\n")
      .slice(1)
      .map((line) => line.split("\t")[1]),
  );
  const cases = ["cases", "passages", "holdout"]
    .flatMap((name) => require("../markdown/" + name + ".json"))
    .filter((row) => ids.has(row.id));
  if (cases.length !== 60 || new Set(cases.map((row) => row.id)).size !== 60 || ids.size !== 60)
    throw Error("Markdown cohort mismatch");
  return cases.map((row) => {
    const [left, right] = row.source.split("<gap>");
    return { id: row.id, lang: "markdown", file: "notes.md", left, right };
  });
}
module.exports = { goCases, markdownCases };
