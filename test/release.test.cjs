const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const manifest = require("../package.json");
test("README commands, defaults and examples match the extension manifest", () => {
  const readme = fs.readFileSync("README.md", "utf8");
  const id = manifest.publisher + "." + manifest.name;
  assert.ok(readme.includes("https://marketplace.visualstudio.com/items?itemName=" + id));
  assert.ok(readme.includes("code --install-extension " + id + " --pre-release"));
  assert.ok(readme.includes("](" + manifest.homepage + ")"));
  const props = manifest.contributes.configuration.properties;
  for (const [key, spec] of Object.entries(props)) {
    const value = Array.isArray(spec.default) ? JSON.stringify(spec.default) : String(spec.default);
    const cell = value ? "`" + value + "`" : "empty";
    assert.ok(readme.includes("| `" + key.split(".")[1] + "` | " + cell + " |"), key);
  }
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
});

test("documentation links resolve to local files and headings", () => {
  const repo = new URL(manifest.repository.url).pathname.replace(/\.git$/, "");
  const raw = "https://raw.githubusercontent.com" + repo + "/main/";
  for (const file of [
    "README.md",
    "CHANGELOG.md",
    "SECURITY.md",
    "PRIVACY.md",
    "CONTRIBUTING.md",
    "RELEASING.md",
    "benchmarks/README.md",
    "benchmarks/languages/README.md",
  ]) {
    const source = fs.readFileSync(file, "utf8");
    const targets = [
      ...Array.from(source.matchAll(/\]\(([^)]+)\)/g), (m) => m[1]),
      ...Array.from(
        source.matchAll(/<(?:a|img|source)\b[^>]*\b(?:href|src|srcset)="([^"]+)"/g),
        (m) => m[1],
      ),
    ];
    for (const link of targets) {
      if (link.toLowerCase().startsWith(raw.toLowerCase())) {
        assert.ok(fs.statSync(link.slice(raw.length)).isFile(), link);
        continue;
      }
      if (link.startsWith("https://")) continue;
      const [relative, anchor] = link.split("#");
      const target = relative ? path.join(path.dirname(file), relative) : file;
      assert.ok(fs.statSync(target).isFile(), target);
      if (anchor) {
        const headings = fs.readFileSync(target, "utf8").matchAll(/^#+ (.+)$/gm);
        const ids = Array.from(headings, ([, title]) =>
          title
            .toLowerCase()
            .replace(/[^a-z0-9 _-]/g, "")
            .replaceAll(" ", "-"),
        );
        assert.ok(ids.includes(anchor), file + " links to missing heading " + link);
      }
    }
  }
});
test("README performance highlights match the recorded Go benchmarks", () => {
  const doc = fs.readFileSync("README.md", "utf8");
  const rows = doc.matchAll(
    /^\| \[.+?\]\(benchmarks\/([-\w]+\.json)\) \| [^|]+ \| ([\d.]+) ms \| ([\d.]+) ms \| (\d+)\/(\d+) \|$/gm,
  );
  const files = [];
  for (const [, file, ...numbers] of rows) {
    files.push(file);
    const { p50, p95, matches, attempts } = require("../benchmarks/" + file).summary;
    assert.deepEqual(numbers.map(Number), [p50, p95, matches, attempts], file);
  }
  assert.deepEqual(files, ["llama.json", "original.json"]);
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
