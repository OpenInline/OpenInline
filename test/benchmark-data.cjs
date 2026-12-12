const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const passingVerdicts = new Set([
  "referenceMatch",
  "sameGoTokens",
  "testsPassed",
  "regionTestsPassed",
  "packageTestsPassed",
]);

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

function checkRow(markdown, cells) {
  const matches = tableRows(markdown).some((row) => {
    if (row.length !== cells.length) return false;
    return cells.every((value, i) =>
      value instanceof RegExp ? value.test(row[i]) : String(value) === row[i],
    );
  });
  assert.ok(matches, "Missing result row: " + cells.join(" | "));
}

function checkSiteRow(cells) {
  checkRow(readFileSync("docs/performance/results.md", "utf8"), cells);
}

module.exports = { passingVerdicts, records, tableRows, checkRow, checkSiteRow };
