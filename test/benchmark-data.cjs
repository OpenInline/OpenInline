const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const passingVerdicts = new Set([
  "referenceMatch",
  "sameGoTokens",
  "testsPassed",
  "regionTestsPassed",
  "packageTestsPassed",
]);

const inconclusive = new Set(["unverified", "requestError"]);
const goVerdicts = new Set([
  ...passingVerdicts,
  ...inconclusive,
  "testsFailed",
  "regionTestsFailed",
  "packageTestsFailed",
  "buildFailed",
  "invalidSyntax",
  "noSuggestion",
]);
const frozen = require("../benchmarks/heldout/behavior/correctness-v1.json").map((row) => row.id);
const markdownIds = ["cases", "passages", "holdout"].flatMap((name) =>
  require("../benchmarks/markdown/" + name + ".json").map((row) => row.id),
);

// Each run times all 512 gaps. Only the frozen subset may carry a verdict.
function gradedGoRows(rows, field = "verdict") {
  assert.deepEqual(
    rows.map((r) => r.gap),
    Array.from({ length: 512 }, (_, i) => String(i)),
  );
  const graded = rows.filter((r) => r[field]);
  assert.deepEqual(
    graded.map((r) => Number(r.gap)),
    frozen,
  );
  for (const row of graded) {
    assert.ok(
      goVerdicts.has(row[field]),
      "Unknown Go verdict at gap " + row.gap + ": " + row[field],
    );
  }
  return graded;
}

// Some older comparisons use interpolated medians. Keep those calculations local.
function nearestRank(samples) {
  const times = samples.map(Number).sort((a, b) => a - b);
  assert.ok(
    times.length && times.every((ms) => Number.isFinite(ms) && ms > 0),
    "Expected positive finite times",
  );
  return (fraction) => times[Math.ceil(fraction * times.length) - 1];
}

function records(file, convert = (value) => value) {
  const [header, ...lines] = readFileSync(file, "utf8")
    .replace(/\r?\n$/, "")
    .split(/\r?\n/);
  const fields = header.split("\t");
  assert.equal(new Set(fields).size, fields.length, file + " has duplicate column names");

  return lines.map((line, i) => {
    const values = line.split("\t");
    assert.equal(values.length, fields.length, file + " line " + (i + 2));
    return Object.fromEntries(fields.map((name, j) => [name, convert(values[j], name)]));
  });
}

// The published result tables use simple, pipe-delimited cells. Compare the
// values, including units and precision, independently of column padding.
function tableRows(markdown) {
  return markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|") && line.endsWith("|"))
    .map((line) =>
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    );
}

// Scope comparisons when a page repeats model or provider names across tables.
function tableContaining(markdown, label) {
  const matches = markdown
    .split(/\r?\n\s*\r?\n/)
    .filter((block) => tableRows(block).some((row) => row[0] === label));
  assert.equal(matches.length, 1, "Expected one table containing " + label);
  return matches[0];
}

function checkRow(markdown, cells) {
  const matches = tableRows(markdown).filter((row) => {
    if (row.length !== cells.length) return false;
    return cells.every((value, i) =>
      value instanceof RegExp ? value.test(row[i]) : String(value) === row[i],
    );
  });
  assert.equal(matches.length, 1, "Expected one result row: " + cells.join(" | "));
}

// The site checker compares rendered bar lengths to the visible chart labels.
// Use the same row checks as the detailed pages for those labels and units.
function highlightTable(model) {
  const overview = readFileSync("docs/performance/index.md", "utf8");
  return tableContaining(overview, model).replace(/<meter [^>]+><\/meter>/g, "");
}

function checkSiteRow(cells) {
  checkRow(readFileSync("docs/performance/results.md", "utf8"), cells);
}

module.exports = {
  passingVerdicts,
  inconclusive,
  gradedGoRows,
  markdownIds,
  nearestRank,
  tableContaining,
  records,
  tableRows,
  checkRow,
  checkSiteRow,
  highlightTable,
};
