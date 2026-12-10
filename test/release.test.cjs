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
test("README Go performance figures match the expanded benchmark records", () => {
  const doc = fs.readFileSync("README.md", "utf8");
  const rows = doc.matchAll(
    /^\| \[.+?\]\(benchmarks\/([-\w]+\.json)\) \| ([\d.]+) ms \| ([\d.]+) ms \| (\d+)\/(\d+) \|$/gm,
  );
  const files = [];
  for (const [, file, ...numbers] of rows) {
    files.push(file);
    const { samples, summary, byKind } = require("../benchmarks/" + file);
    assert.deepEqual(
      numbers.map(Number),
      [summary.ms50, summary.ms95, summary.formatted, summary.n],
      file,
    );
    assert.equal(new Set(samples.map((row) => row.id)).size, samples.length);
    for (const [kind, totals] of Object.entries({ all: summary, ...byKind })) {
      const group = samples.filter((row) => kind === "all" || row.kind === kind);
      assert.equal(group.length, totals.n);
      for (const key of ["offered", "exact", "formatted", "parse", "error"])
        assert.equal(group.filter((row) => row[key]).length, totals[key], file + " " + key);
      for (const field of ["ms", "first"]) {
        const times = group
          .map((row) => row[field])
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
        if (!times.length) continue;
        for (const p of [50, 95])
          assert.equal(
            Number(times[Math.ceil((times.length * p) / 100) - 1].toFixed(1)),
            totals[field + p],
            file + " " + kind + " " + field + p,
          );
      }
    }
    if (summary.buildEligible) {
      assert.equal(samples.filter((x) => x.build).length, summary.buildEligible);
      assert.equal(samples.filter((x) => x.build === "pass").length, summary.built);
    }
  }
  assert.deepEqual(files, ["heldout.json", "go-editor.json", "go-typing.json"]);
  const editor = require("../benchmarks/go-editor.json");
  const rapid = require("../benchmarks/go-typing.json");
  assert.ok(rapid.samples.every((row) => editor.samples.some((x) => x.id === row.id)));
  assert.equal(editor.cross.filter((row) => row.passed).length, 36);
  assert.equal(
    fs.readFileSync("benchmarks/heldout/gaps.tsv", "utf8").trim().split("\n").length - 1,
    512,
  );
});
test("public MLX benchmark tables agree with the matched Go cases", () => {
  const doc = fs.readFileSync("benchmarks/README.md", "utf8");
  const memory = require("../benchmarks/mlx-memory.json");
  const readme = fs.readFileSync("README.md", "utf8");
  const workloads = {
    heldout: "Current file",
    "go-editor": "VS Code with gopls",
    "go-typing": "Rapid typing (editor subset)",
  };
  for (const precision of ["bf16", "q8", "q4"]) {
    const file = precision === "bf16" ? null : require("../benchmarks/mlx-" + precision + ".json");
    const label = precision.toUpperCase();
    if (file) {
      assert.ok(doc.includes(file.metadata.model + "/tree/" + file.metadata.revision));
      assert.equal(file.metadata.precision, label);
    }
    const peak = (Math.max(...memory[precision]) / 1e9).toFixed(2);
    for (const [suite, workload] of Object.entries(workloads)) {
      const { samples } = require("../benchmarks/" + suite + ".json");
      const rows = file ? file[suite] : samples;
      const ids = (data) => data.map((row) => row.id);
      assert.deepEqual(ids(rows), ids(samples));
      const count = (key) => rows.filter((row) => row[key]).length;
      const time = (p, key = "ms") => {
        const values = rows
          .map((row) => row[key])
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
        return values[Math.ceil(p * values.length) - 1].toFixed(1) + " ms";
      };
      const cells = [label];
      if (suite === "heldout")
        cells.push(count("offered") + "/" + rows.length, peak + " GB", time(0.5, "first"));
      else
        cells.push(
          suite === "go-editor" ? "VS Code" : "Rapid typing",
          count("offered") + "/" + rows.length,
        );
      const results = [time(0.5), time(0.95), count("formatted") + "/" + rows.length];
      if (precision === "q8") {
        const row = "| " + [workload, ...results].join(" | ") + " |";
        assert.ok(readme.includes(row), row);
      }
      cells.push(...results);
      if (suite === "heldout") cells.push(count("parse") + "/" + rows.length);
      else {
        assert.deepEqual(
          ids(rows.filter((row) => row.build)),
          ids(samples.filter((row) => row.build)),
        );
        cells.push(rows.filter((row) => row.build === "pass").length + "/" + count("build"));
      }
      const line = "| " + cells.join(" | ") + " |";
      assert.ok(doc.includes(line), line);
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
