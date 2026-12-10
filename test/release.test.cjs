const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const manifest = require("../package.json");
test("every setting, command, sample and documentation link is usable", () => {
  const readme = fs.readFileSync("README.md", "utf8");
  const props = manifest.contributes.configuration.properties;
  for (const key of Object.keys(props))
    assert.ok(readme.includes("| `" + key.split(".")[1] + "` |"), key);
  for (const cmd of manifest.contributes.commands)
    assert.ok(readme.includes("| " + cmd.title + " |"), cmd.title);
  for (const block of readme.matchAll(/```json\n([\s\S]+?)\n```/g)) {
    const sample = JSON.parse(block[1]);
    if (Array.isArray(sample)) {
      for (const binding of sample)
        assert.ok(manifest.contributes.commands.some((c) => c.command === binding.command));
    } else
      for (const [key, value] of Object.entries(sample)) {
        const spec = props[key];
        assert.ok(spec, key);
        assert.equal(typeof value, typeof spec.default);
        if (spec.enum) assert.ok(spec.enum.includes(value));
        if (spec.minimum !== undefined) assert.ok(value >= spec.minimum && value <= spec.maximum);
      }
  }
  for (const file of [
    "README.md",
    "SECURITY.md",
    "PRIVACY.md",
    "CONTRIBUTING.md",
    "RELEASING.md",
    "benchmarks/README.md",
  ]) {
    const source = fs.readFileSync(file, "utf8");
    for (const link of source.matchAll(/\]\(([^)]+)\)/g)) {
      if (link[1].startsWith("https://")) continue;
      const target = path.join(path.dirname(file), link[1].split("#")[0]);
      assert.ok(fs.existsSync(target), target);
    }
  }
});
test("published stock benchmark totals and percentiles agree with every recorded sample", () => {
  const doc = fs.readFileSync("benchmarks/README.md", "utf8");
  const rows = [
    ...doc.matchAll(
      /^\| \[.+?\]\(([-\w]+\.json)\) \| (\d+) \| (\d+) \| ([\d.]+) \| ([\d.]+) \/ ([\d.]+) \|$/gm,
    ),
  ];
  assert.equal(rows.length, 7);
  for (const [, file, ...numbers] of rows) {
    const { samples, summary } = require("../benchmarks/" + file);
    assert.equal(samples.length, 36);
    assert.equal(summary.attempts, samples.length);
    assert.ok(samples.every((s) => !s.error && s.offered && s.ms <= 1500));
    const q = (key, p) =>
      samples.map((s) => s[key]).sort((a, b) => a - b)[Math.ceil(samples.length * p) - 1];
    const values = [
      samples.filter((s) => s.exact).length,
      samples.filter((s) => s.match).length,
      q("first", 0.5),
      q("ms", 0.5),
      q("ms", 0.95),
    ];
    assert.deepEqual(numbers.map(Number), values, file);
    assert.deepEqual(
      [summary.exact, summary.matches, summary.firstP50, summary.p50, summary.p95],
      values,
    );
  }
});
