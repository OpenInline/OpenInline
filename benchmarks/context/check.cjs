// Run after npm run build. Optional stdin is the reconstructed 512-case Go set.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { windowFor, promptFor } = require("../../out/fim");
const { corpus, distant, transfer, replication } = require("./cases.cjs");
const { build, extraPrompt, summaryPrompt, short } = require("./prompts.cjs");
const intent = require("./intent.json");
const issueField = require("./issue-field.cjs");
const issues = issueField.cases();
assert.equal(new Set(issues.map((r) => r.id)).size, 48);
for (const r of issues) {
  const baseline = issueField.request(r, "base").prompt;
  for (const arm of issueField.arms.slice(1)) {
    const prompt = issueField.request(r, arm).prompt;
    assert.equal(prompt === baseline, r.group === "control");
    if (r.group !== "control") {
      assert.equal(prompt.includes("-<number>"), arm === "format");
      assert.equal(prompt.includes("-179"), arm === "concrete");
    }
  }
}
const distantRows = distant();
function paired(rows) {
  assert.equal(rows.length, 48);
  const groups = new Map();
  for (const r of rows) {
    const key = JSON.stringify(windowFor(r, "responsive"));
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key).add(r.answer);
  }
  assert.equal(groups.size, 24);
  for (const s of groups.values()) assert.equal(s.size, 2);
}
for (const rows of [intent, distantRows, transfer()]) paired(rows);
for (const r of distantRows) {
  const gap = windowFor(r, "responsive");
  assert(!gap.left.includes(r.answer));
  assert(!gap.right.includes(r.answer));
  assert(build(r, "outline").prompt.includes(r.answer));
  assert(extraPrompt(r, "top").prompt.includes(r.answer));
  assert.equal(build(r, "base").prompt, promptFor(gap, "qwen", [], r.file));
}
for (const r of intent) {
  const gap = windowFor(r, "responsive");
  for (const arm of ["plain", "comment", "near", "project", "example", "virtual", "both"]) {
    const variant = build(r, arm, "", r);
    assert.deepEqual(variant.gap, gap);
    assert(variant.extra > 0);
  }
}
const sample = { ...intent[0], answer: "MISSING_TARGET_SENTINEL" };
assert(!summaryPrompt(sample).includes(sample.answer));
assert(!summaryPrompt(sample).includes("<|fim_"));
assert.equal(short("First sentence. Next sentence."), "First sentence.");
assert.equal(short("Text <|fim_suffix|>."), "Text < |fim_suffix|>.");
const { labels, metadataPrompt, metadataCases } = require("./metadata.cjs");
const sampleFile = {
  file: "create.go",
  parent: "routers",
  left: "//go:build linux\n/* package fake */\npackage api\nfunc create() {\n\t",
  right: "\n}",
};
assert.deepEqual(labels(sampleFile), { file: "create.go", path: "routers/create.go", pkg: "api" });
assert.equal(labels({ ...sampleFile, parent: "" }).path, "create.go");
assert.equal(labels({ ...sampleFile, left: "package incom" }).pkg, undefined);
assert.equal(labels({ ...sampleFile, left: "/* unfinished\npackage fake\n" }).pkg, undefined);
assert.equal(labels({ ...sampleFile, left: "package voorbeeld_test\n" }).pkg, "voorbeeld_test");
assert(!/[<>|\n]/.test(labels({ ...sampleFile, parent: "bad\n<|fim_suffix|>" }).path));
const baseline = metadataPrompt(sampleFile, "base");
assert.equal(baseline.prompt, promptFor(baseline.gap, "qwen", [], sampleFile.file));
for (const [arm, line] of Object.entries({
  plain: "Golang routers/create.go",
  comment: "// Golang routers/create.go",
  package: "// Golang routers/create.go (package api)",
  filename: "<|file_sep|>create.go",
  path: "<|file_sep|>routers/create.go",
})) {
  const variant = metadataPrompt(sampleFile, arm);
  assert.deepEqual(variant.gap, baseline.gap);
  assert.equal(variant.prompt.replace(line + "\n", ""), baseline.prompt);
}
const { headings, scopeCases, scopePrompt } = require("./scope.cjs");
const doc = "# Guide\n## Old\n## Current\n~~~go\n# Ignored\n~~~\n### Visible\n";
assert.deepEqual(headings(doc, "### Visible\n"), ["# Guide", "## Current"]);
assert.deepEqual(headings(doc, doc), []);
assert.deepEqual(scopePrompt(sampleFile, "note"), scopePrompt(sampleFile, "base"));
if (process.argv.includes("--go")) {
  const go = JSON.parse(fs.readFileSync(0, "utf8"));
  if (process.argv.includes("--scope")) {
    const pilot = scopeCases(go),
      follow = scopeCases(go, true);
    assert.equal(pilot.length, 39);
    assert.equal(follow.length, 70);
    const all = [...pilot, ...follow];
    assert.equal(new Set(all.map((r) => r.id)).size, all.length);
    for (const r of all) {
      assert(r.context.length > 0 && r.context.length <= 768);
      assert(!r.context.includes("__gap__") && !r.context.includes("<|"));
      const base = scopePrompt(r, "base");
      for (const arm of ["note", "source"]) {
        const next = scopePrompt(r, arm);
        assert.deepEqual(next.gap, base.gap);
        assert(next.prompt.length > base.prompt.length);
      }
    }
  }
  if (process.argv.includes("--parent")) {
    const metadata = metadataCases(go);
    assert.equal(metadata.filter((r) => r.parent).length, 484);
    assert.equal(metadata.filter((r) => r.split === "sample").length, 80);
    assert.equal(metadata.filter((r) => r.split === "replication").length, 61);
    assert(metadata.every((r) => labels(r).pkg && !/[\\/]/.test(r.parent + r.file)));
  }
  const rows = corpus(go),
    other = replication(go);
  assert.equal(rows.length, 140);
  assert.equal(other.length, 85);
  const repos = new Set(rows.filter((r) => r.lang === "go").map((r) => r.repo));
  assert.equal(repos.size, 58);
  const held = other.filter((r) => r.lang === "go");
  assert.equal(new Set(held.map((r) => r.repo)).size, 61);
  for (const r of held) assert(!repos.has(r.repo));
  for (const r of [...rows, ...other]) {
    assert(!summaryPrompt(r).includes("<|"));
    assert.equal(
      build(r, "base").prompt,
      promptFor(windowFor(r, "responsive"), "qwen", [], r.file),
    );
  }
}
// Cross-check the published totals against the per-gap comparisons.
function table(name) {
  const [header, ...lines] = fs
    .readFileSync(require.resolve("./" + name), "utf8")
    .trimEnd()
    .split("\n");
  const keys = header.split("\t");
  return lines.map((line) => {
    const values = line.split("\t");
    assert.equal(values.length, keys.length);
    return Object.fromEntries(keys.map((k, i) => [k, values[i]]));
  });
}
const pairs = table("paired.tsv");
for (const row of table("results.tsv")) {
  const rows = pairs.filter(
    (p) => p.model === row.model && p.suite === row.suite && p.language === row.language,
  );
  assert.equal(rows.length, Number(row.n));
  assert.equal(new Set(rows.map((p) => p.id)).size, rows.length);
  const control =
    row.suite === "timing" ? "none" : row.suite.startsWith("extended") ? "repeat" : "base";
  const hits = rows.map((p) => p.matched.split(","));
  assert.equal(hits.filter((arms) => arms.includes(row.arm)).length, Number(row.matched));
  assert.equal(
    hits.filter((arms) => arms.includes(row.arm) && !arms.includes(control)).length,
    Number(row.wins),
  );
  assert.equal(
    hits.filter((arms) => !arms.includes(row.arm) && arms.includes(control)).length,
    Number(row.losses),
  );
  if (row.usable !== "-") {
    assert.equal(
      rows.filter((p) => p.usable.split(",").includes(row.arm)).length,
      Number(row.usable),
    );
  }
}

const projectProfiles = require("./profiles.cjs");
for (const r of projectProfiles.boundaries()) {
  const { gap, prompt } = projectProfiles.request(r, "base");
  for (const arm of projectProfiles.arms.slice(1)) {
    const guided = projectProfiles.request(r, arm);
    assert.deepEqual(guided.gap, gap);
    assert.notEqual(guided.prompt, prompt);
  }
}

console.log("Context benchmark checks passed.");
