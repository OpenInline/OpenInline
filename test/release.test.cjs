const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const manifest = require("../package.json");
test("README installation, commands and settings match the extension manifest", () => {
  const readme = fs.readFileSync("README.md", "utf8");
  const id = manifest.publisher + "." + manifest.name;
  assert.ok(readme.includes("https://marketplace.visualstudio.com/items?itemName=" + id));
  assert.ok(readme.includes("code --install-extension " + id + " --pre-release"));
  assert.equal(manifest.homepage, "https://docs.openinline.dev/");
  assert.ok(readme.includes('href="' + manifest.homepage + '"'));
  const commands = new Set(manifest.contributes.commands.map((c) => c.title));
  for (const [, title] of readme.matchAll(/\*\*OpenInline: ([^*]+)\*\*/g))
    assert.ok(commands.has(title), title);
  for (const [name] of readme.matchAll(/openInline\.\w+/g))
    assert.ok(manifest.contributes.configuration.properties[name], name);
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
    "benchmarks/preview-0.5/README.md",
    "benchmarks/go-functional/README.md",
    "benchmarks/go-functional/results.md",
    "benchmarks/heldout/behavior/README.md",
    "benchmarks/heldout/behavior/model-comparison.md",
    "benchmarks/languages/README.md",
    "benchmarks/markdown/README.md",
    "benchmarks/markdown/round2.md",
    "benchmarks/markdown/qwen7.md",
    "benchmarks/markdown/switching.md",
    "benchmarks/markdown/stopping.md",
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
      const stat = fs.statSync(target);
      assert.ok(stat.isFile() || (!anchor && stat.isDirectory()), target);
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
test("Go workload summaries match all recorded samples", () => {
  for (const file of ["heldout.json", "go-editor.json", "go-typing.json"]) {
    const { samples, summary, byKind } = require("../benchmarks/" + file);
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
  const editor = require("../benchmarks/go-editor.json");
  const rapid = require("../benchmarks/go-typing.json");
  assert.ok(rapid.samples.every((row) => editor.samples.some((x) => x.id === row.id)));
  assert.equal(editor.cross.filter((row) => row.passed).length, 36);
  assert.equal(
    fs.readFileSync("benchmarks/heldout/gaps.tsv", "utf8").trim().split("\n").length - 1,
    512,
  );
});
function checkSiteRow(cells) {
  const page = fs.readFileSync("docs/performance/results.md", "utf8");
  const row = "| " + cells.join(" | ") + " |";
  assert.ok(page.includes(row), row);
}

test("base model results use the same Go gaps, typing sequences and build targets", () => {
  const dir = "benchmarks/heldout/";
  const models = require("../benchmarks/heldout/models.json");
  const [header, ...lines] = fs
    .readFileSync(dir + "models.tsv", "utf8")
    .trimEnd()
    .split("\n");
  assert.equal(header, "run\tsuite\tid\toffered\texact\tmatched\tparsed\ttimeout\tbuild\ttotal_ms");
  const rows = lines.map((line) => {
    const [run, suite, id, offered, exact, matched, parsed, timeout, build, ms] = line.split("\t");
    for (const flag of [offered, exact, matched, parsed]) assert.match(flag, /^[01]$/);
    assert.ok(+ms > 0 && Number.isFinite(+ms));
    assert.ok(+exact <= +matched && +matched <= +parsed && +parsed <= +offered);
    if (suite === "heldout") assert.match(timeout, /^[01]$/);
    else assert.equal(timeout, "");
    return { run, suite, id: +id, ms: +ms, offered: +offered, matched: +matched, build };
  });
  const names = {
    q15: "Qwen 1.5B",
    q3: "Qwen 3B",
    q7: "Qwen 7B",
    ibm3: "Granite 3B",
    cpp15: "Qwen 1.5B GGUF",
  };
  assert.equal(rows.length, Object.keys(names).length * (512 + 158 + 48));
  for (const [run, name] of Object.entries(names)) {
    const model = models[run];
    assert.match(model.revision, /^[0-9a-f]{40}$/);
    assert.equal(model.template, run === "ibm3" ? "starcoder" : "qwen");
    assert.equal(model.metric, run === "cpp15" ? "rss" : "phys_footprint");
    const gb = (bytes) => (bytes / 1e9).toFixed(2) + " GB";
    const checkpoint = {
      q15: "Qwen2.5-Coder 1.5B Base",
      q3: "Qwen2.5-Coder 3B Base",
      q7: "Qwen2.5-Coder 7B Base",
      ibm3: "IBM Granite 3B Code Base",
      cpp15: "Qwen2.5-Coder 1.5B Base",
    }[run];
    const format = run === "cpp15" ? ["llama.cpp", "GGUF Q8_0 (8-bit)"] : ["oMLX", "MLX 8-bit"];
    const memory = [checkpoint, ...format, gb(model.weightBytes), gb(model.peakBytes)];
    checkSiteRow(memory);
    if (["q15", "q7", "cpp15"].includes(run)) {
      const guide = fs.readFileSync("docs/providers/index.md", "utf8");
      assert.ok(guide.includes("| " + memory.join(" | ") + " |"));
    }
    for (const suite of ["heldout", "go-editor", "go-typing"]) {
      const samples = rows.filter((r) => r.run === run && r.suite === suite);
      const previous = require("../benchmarks/" + suite + ".json").samples;
      const ids = (list) => list.map((r) => r.id);
      assert.deepEqual(ids(samples), ids(previous));
      const builds = (list) => list.filter((r) => r.build);
      assert.deepEqual(ids(builds(samples)), ids(builds(previous)));
      for (const r of builds(samples)) assert.match(r.build, /^(pass|fail|missing)$/);
      const times = samples.map((r) => r.ms).sort((a, b) => a - b);
      const time = (p) => times[Math.ceil(times.length * p) - 1].toFixed(1) + " ms";
      const fraction = (key) => samples.filter((r) => r[key]).length + "/" + samples.length;
      const hits = samples.filter((r) => r.matched && r.ms <= 250).length;
      const built = samples.filter((r) => r.build === "pass").length + "/" + builds(samples).length;
      const cells = [name, time(0.5), time(0.95)];
      checkSiteRow([
        ...cells,
        fraction("offered"),
        fraction("matched"),
        suite === "heldout" ? hits : built,
      ]);
    }
  }
});

test("published correctness and speed use the frozen gaps and all 512 timings", () => {
  const dir = "benchmarks/heldout/behavior/";
  const ids = require("../benchmarks/heldout/behavior/correctness-v1.json").map((r) => r.id);
  const readme = fs.readFileSync("README.md", "utf8");
  const report = fs.readFileSync(dir + "model-comparison.md", "utf8");
  const [, ...lines] = fs
    .readFileSync(dir + "model-comparison.tsv", "utf8")
    .trimEnd()
    .split("\n");
  const groups = new Map();
  for (const line of lines) {
    const [model, id, , , , verdict, ms] = line.split("\t");
    if (!groups.has(model)) groups.set(model, []);
    groups.get(model).push({ id: Number(id), ms: Number(ms), verdict });
  }
  assert.equal(groups.size, 8);
  const pass = new Set([
    "referenceMatch",
    "sameGoTokens",
    "testsPassed",
    "regionTestsPassed",
    "packageTestsPassed",
  ]);
  const inconclusive = new Set(["unverified", "requestError"]);
  const miss = new Set([
    "testsFailed",
    "regionTestsFailed",
    "packageTestsFailed",
    "buildFailed",
    "invalidSyntax",
    "noSuggestion",
  ]);
  for (const [model, rows] of groups) {
    assert.deepEqual(
      rows.map((r) => r.id),
      Array.from({ length: 512 }, (_, i) => i),
    );
    const graded = rows.filter((r) => r.verdict);
    assert.deepEqual(
      graded.map((r) => r.id),
      ids,
    );
    for (const { verdict } of graded)
      assert.ok(pass.has(verdict) || miss.has(verdict) || inconclusive.has(verdict), verdict);
    assert.ok(rows.every((r) => Number.isFinite(r.ms) && r.ms > 0));
    const correct = graded.filter((r) => pass.has(r.verdict));
    const unknown = graded.filter((r) => inconclusive.has(r.verdict)).length;
    const fast = correct.filter((r) => r.ms <= 250).length;
    const times = rows.map((r) => r.ms).sort((a, b) => a - b);
    const latency = (p) => times[Math.ceil(times.length * p) - 1];
    const pair = latency(0.5).toFixed(1) + " / " + latency(0.95).toFixed(1);
    assert.ok(report.includes(`| ${model} | ${correct.length} | ${unknown} | ${fast} | ${pair} |`));
    const site = fs.readFileSync("docs/performance/results.md", "utf8");
    assert.ok(
      site.includes(`| ${model} | ${correct.length} | ${unknown} | ${fast} | ${pair} ms |`),
    );
    if (model.startsWith("Qwen2.5-Coder ")) {
      const label = model.replace("Qwen2.5-Coder ", "").replace(/Q(\d+)/, "$1-bit");
      const cells = [label, correct.length, fast, Math.round(latency(0.5)) + " ms"];
      assert.ok(readme.includes("| " + cells.join(" | ") + " |"));
    }
  }
});

test("stock server comparisons agree with all 512 gaps and 144 follow-ups per run", () => {
  const memory = require("../benchmarks/heldout/server-memory.json");
  function load(name) {
    const [header, ...rows] = fs
      .readFileSync("benchmarks/heldout/" + name + ".tsv", "utf8")
      .trim()
      .split("\n");
    const fields = header.split("\t");
    return rows.map((line) => {
      const values = line.split("\t");
      assert.equal(values.length, fields.length);
      return Object.fromEntries(
        fields.map((field, i) => [
          field,
          i === 0 ? values[i] : values[i] === "" ? null : Number(values[i]),
        ]),
      );
    });
  }
  function time(rows, key, fraction = 0.5) {
    const times = rows
      .map((r) => r[key])
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    return times[Math.ceil(times.length * fraction) - 1].toFixed(1) + " ms";
  }
  const samples = load("servers");
  const revisits = load("revisits");
  const labels = {
    off1: "Off, 1",
    off8: "Off, 8",
    ssd1: "SSD, 1",
    ssd8: "SSD, 8",
    hot1: "SSD + RAM, 1",
    cpp: "llama.cpp",
  };
  assert.equal(samples.length, 512 * Object.keys(labels).length);
  assert.equal(revisits.length, 144 * Object.keys(labels).length);
  const mlx = samples.filter((r) => r.run === "off1");
  const cpp = samples.filter((r) => r.run === "cpp");
  const within = (rows) => rows.filter((r) => r.matched && r.total_ms <= 250).length;
  const shared = (rows, other) => rows.filter((r, i) => r.matched && other[i].matched);
  const both = shared(mlx, cpp);
  assert.deepEqual([within(mlx), within(cpp), both.length], [233, 207, 235]);
  assert.equal(time(both, "total_ms", 0.95), "230.8 ms");
  assert.equal(time(shared(cpp, mlx), "total_ms", 0.95), "280.2 ms");
  for (const [run, label] of Object.entries(labels)) {
    const rows = samples.filter((r) => r.run === run);
    const follow = revisits.filter((r) => r.run === run);
    assert.equal(rows.length, 512);
    assert.equal(follow.length, 144);
    assert.ok(rows.every((r, i) => r.gap === i && r.matched <= r.parsed && r.parsed <= r.offered));
    assert.ok(
      follow.every(
        (r, i) =>
          r.sequence === i &&
          r.files === [1, 4, 12][Math.floor(i / 48)] &&
          r.typed === Math.floor(i / r.files) % 4,
      ),
    );
    for (const r of [...rows, ...follow]) {
      assert.equal(r.error, 0);
      assert.ok(
        r.total_ms > 0 && (r.first_ms === null || (r.first_ms > 0 && r.first_ms <= r.total_ms)),
      );
    }
    const median = time(rows, "total_ms"),
      p95 = time(rows, "total_ms", 0.95);
    const matches = rows.filter((r) => r.matched).length;
    if (run === "off1" || run === "cpp") {
      const server = run === "cpp" ? "llama.cpp (GGUF Q8_0) with n-grams" : "oMLX (MLX 8-bit)";
      const cells = [server, median, p95, matches + "/512"];
      checkSiteRow(cells);
    }
    if (run === "cpp") continue;
    assert.equal(memory[run].metric, "phys_footprint");
    checkSiteRow([
      label,
      time(rows, "first_ms"),
      median,
      p95,
      matches,
      (memory[run].peakBytes / 1e9).toFixed(2) + " GB",
    ]);
    const first = [1, 4, 12].map((width) => {
      const edits = follow.filter((r) => r.files === width && r.typed > 0);
      assert.equal(edits.length, 36);
      return time(edits, "first_ms");
    });
    checkSiteRow([label, ...first]);
  }
});

test("public MLX benchmark tables agree with the matched Go cases", () => {
  const doc = fs.readFileSync("benchmarks/README.md", "utf8");
  const memory = require("../benchmarks/mlx-memory.json");
  for (const precision of ["bf16", "q8", "q4"]) {
    const file = precision === "bf16" ? null : require("../benchmarks/mlx-" + precision + ".json");
    const label = precision.toUpperCase();
    if (file) {
      assert.ok(doc.includes(file.metadata.model + "/tree/" + file.metadata.revision));
      assert.equal(file.metadata.precision, label);
    }
    const peak = (Math.max(...memory[precision]) / 1e9).toFixed(2);
    for (const suite of ["heldout", "go-editor", "go-typing"]) {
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
      const source = file ? "MLX Community " + label : "Official BF16";
      checkSiteRow([source, ...(suite === "heldout" ? [time(0.5, "first")] : []), ...results]);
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

test("llama.cpp comparison agrees with the recorded latency and memory samples", () => {
  const doc = fs.readFileSync("benchmarks/README.md", "utf8");
  const [header, ...lines] = fs
    .readFileSync("benchmarks/heldout/llama.tsv", "utf8")
    .trim()
    .split("\n");
  const names = header.split("\t");
  const rows = lines.map((line, id) => {
    const values = line.split("\t").map(Number);
    assert.equal(values.length, names.length);
    assert.equal(values[0], id);
    assert.ok(values.every(Number.isFinite));
    const row = Object.fromEntries(names.map((name, i) => [name, values[i]]));
    assert.ok(row.matched <= row.parsed);
    return row;
  });
  assert.equal(rows.length, 512);
  assert.equal(rows.filter((r) => r.matched).length, 247);
  assert.equal(rows.filter((r) => r.parsed).length, 456);
  const memory = require("../benchmarks/heldout/llama-memory.json");
  for (const name of ["plain", "ngram", "ngram256", "ngram8192"]) {
    const times = rows.map((r) => r[name + "_total_ms"]);
    const first = rows.map((r) => r[name + "_first_ms"]);
    assert.ok(first.every((ms, i) => ms > 0 && ms <= times[i]));
    const rank = (a, p) => [...a].sort((a, b) => a - b)[Math.ceil(p * a.length) - 1].toFixed(1);
    const within = rows.filter((r, i) => r.matched && times[i] <= 250).length;
    const info = memory[name];
    checkSiteRow([
      name === "plain" ? "Off" : "On",
      info.cacheMiB.toLocaleString("en-US") + " MiB",
      rank(times, 0.5) + " ms",
      rank(times, 0.95) + " ms",
      (info.peakRssBytes / 1e9).toFixed(2) + " GB",
    ]);
    const line = [
      name === "plain" ? "Off" : "3 / 4",
      info.cacheMiB,
      (info.peakRssBytes / 1e9).toFixed(2) + " GB",
      rank(first, 0.5) + " ms",
      rank(times, 0.5) + " ms",
      rank(times, 0.95) + " ms",
      within,
    ];
    assert.ok(doc.includes("| " + line.join(" | ") + " |"), name);
  }
});

test("Go stopping comparison covers both full suites and the four stress cases", () => {
  const doc = fs.readFileSync("benchmarks/README.md", "utf8");
  const rows = fs
    .readFileSync("benchmarks/heldout/stopping.tsv", "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => line.split("\t"));
  assert.equal(rows.length, 1408);
  for (const [id, name, n, siteLabel] of [
    ["gguf", "GGUF", 512, "llama.cpp (GGUF Q8_0)"],
    ["mlx", "MLX", 512, "oMLX (MLX 8-bit)"],
    ["stress", "Stress test (GGUF)", 384, "Go standard library, llama.cpp (GGUF Q8_0)"],
  ]) {
    const suite = rows.filter((row) => row[0] === id);
    assert.equal(suite.length, n);
    assert.ok(suite.every((r, i) => Number(r[1]) === i && r.length === 9));
    const count = (j) => suite.reduce((a, r) => a + Number(r[j]), 0);
    const median = (j) =>
      suite
        .map((r) => Number(r[j]))
        .sort((a, b) => a - b)
        [n / 2 - 1].toFixed(1);
    assert.ok(
      doc.includes(
        `| ${name} | ${n} | ${count(5)} → ${count(6)} | ${count(7)} → ${count(8)} | ${median(3)} → ${median(4)} ms |`,
      ),
    );
    checkSiteRow([siteLabel, n, count(5), count(6)]);
    if (id === "stress") {
      for (const [kind, change] of Object.entries({
        inline: 6,
        construct: 0,
        "pair-mid": -12,
        "pair-blank": 0,
      })) {
        const group = suite.filter((r) => r[2] === kind);
        assert.equal(group.length, 96);
        assert.equal(
          group.reduce((a, r) => a + Number(r[6]) - Number(r[5]), 0),
          change,
        );
      }
    }
  }
});

test("optional language scores include every checked-in example once per model", () => {
  const base = "benchmarks/languages/";
  const doc = fs.readFileSync(base + "README.md", "utf8");
  const load = (name) => JSON.parse(fs.readFileSync(base + name + ".json", "utf8"));
  const keys = [];
  for (const language of ["typescript", "nodejs", "python", "java"]) {
    for (const c of load(language)) keys.push(["original", language, c.id].join("\t"));
  }
  for (const [group, file] of [
    ["extra", "holdout"],
    ["expanded", "expanded"],
  ]) {
    for (const c of load(file)) keys.push([group, c.lang, c.id].join("\t"));
  }
  const [header, ...lines] = fs
    .readFileSync(base + "preview.tsv", "utf8")
    .trim()
    .split("\n");
  assert.equal(lines.length, 84);
  const data = lines.map((r) => r.split("\t"));
  assert.deepEqual(data.map((r) => r.slice(0, 3).join("\t")).sort(), keys.sort());
  for (const [id, model] of [
    ["gguf", "llama.cpp Q8_0"],
    ["mlx8", "oMLX 8-bit"],
    ["bf16", "oMLX BF16"],
  ]) {
    const scores = ["go", "generic", "language"].map((rule) => {
      const i = header.split("\t").indexOf(id + "_" + rule);
      const values = data.map((r) => r[i]);
      assert.ok(values.every((v) => ["exact", "pass", "fail", "invalid"].includes(v)));
      return values.filter((v) => v === "exact" || v === "pass").length;
    });
    const i = header.split("\t").indexOf(id + "_language");
    const exact = data.filter((r) => r[i] === "exact").length;
    assert.ok(doc.includes("| " + [model, ...scores, exact].join(" | ") + " |"));
  }
});

test("Markdown benchmark tables match the recorded model and switching runs", () => {
  const page = fs.readFileSync("docs/performance/markdown.md", "utf8");
  const read = (name) => {
    const [header, ...rows] = fs
      .readFileSync("benchmarks/markdown/" + name + ".tsv", "utf8")
      .trimEnd()
      .split("\n");
    const keys = header.split("\t");
    return rows.map((line) => {
      const values = line.split("\t");
      assert.equal(values.length, keys.length);
      return Object.fromEntries(keys.map((key, i) => [key, values[i]]));
    });
  };
  function checkRow(label, rows) {
    const ms = rows.map((r) => Number(r.ms)).sort((a, b) => a - b);
    const percentile = (p) => Math.round(ms[Math.ceil(ms.length * p) - 1]);
    const row = `| ${label} | ${percentile(0.5)} ms | ${percentile(0.95)} ms |`;
    assert.ok(page.includes(row), row);
  }
  const scores = read("qwen7");
  assert.equal(scores.length, 360);
  for (const model of ["1.5B 8-bit", "7B 4-bit", "7B 8-bit"]) {
    const rows = scores.filter((r) => r.run === model.replace(" ", "-"));
    assert.equal(new Set(rows.map((r) => r.id)).size, 120);
    const usable = rows.filter((r) => ["exact", "alternate"].includes(r.grade)).length;
    checkRow(model + " | " + usable, rows);
  }
  const trials = read("switching");
  assert.equal(trials.length, 344);
  for (const r of trials) {
    const go = r.lang === "go";
    assert.ok(go || r.lang === "markdown");
    assert.equal(r.model, go ? "Qwen2.5-Coder-1.5B-8bit" : "Qwen2.5-Coder-7B-4bit");
    assert.equal(r.cap, go ? "128" : "24");
  }
  for (const [target, other] of [
    ["Go", "Markdown"],
    ["Markdown", "Go"],
  ]) {
    const rows = trials.filter(
      (r) => ["go1", "md1"].includes(r.run) && r.lang === target.toLowerCase(),
    );
    const same = rows.filter((r) => r.phase === "same");
    const switched = rows.filter((r) => r.phase === "switch");
    const prompts = (group) => group.map((r) => [r.run, r.id, r.prompt].join("/")).sort();
    assert.equal(new Set(prompts(same)).size, 64);
    assert.deepEqual(prompts(same), prompts(switched));
    checkRow(target + " → " + target, same);
    checkRow(other + " → " + target, switched);
  }
  const memory = read("switching-memory");
  assert.equal(memory.length, 6);
  const peak = Math.max(...memory.map((r) => Number(r.peak)));
  assert.ok(page.includes(`**${peak.toFixed(2)} GB**`));
});

test("editor comparison reports the same frozen gaps for all four providers", () => {
  const dir = "benchmarks/heldout/editor/";
  const totals = JSON.parse(fs.readFileSync(dir + "summary.json", "utf8"));
  const page = fs.readFileSync("docs/performance/extensions.md", "utf8");
  const ids = require("../benchmarks/heldout/behavior/correctness-v1.json").map((r) => r.id);
  const lines = fs
    .readFileSync(dir + "per-gap.tsv", "utf8")
    .trimEnd()
    .split("\n")
    .slice(1);
  const names = {
    openinline: "OpenInline",
    continue: "Continue",
    twinny: "Twinny",
    llama: "llama.vscode",
  };
  assert.equal(lines.length, 4 * 512);
  const pass = new Set([
    "referenceMatch",
    "sameGoTokens",
    "testsPassed",
    "regionTestsPassed",
    "packageTestsPassed",
  ]);
  for (const [id, label] of Object.entries(names)) {
    const rows = lines.map((l) => l.split("\t")).filter((r) => r[0] === id);
    assert.deepEqual(
      rows.map((r) => +r[1]),
      Array.from({ length: 512 }, (_, i) => i),
    );
    assert.deepEqual(
      rows.filter((r) => r[7]).map((r) => +r[1]),
      ids,
    );
    const confirmed = rows.filter((r) => pass.has(r[7]));
    const unknown = rows.filter((r) => r[7] === "unverified").length;
    const offers = rows.filter((r) => r[4] === "1" || r[5] === "1").length;
    const timings = rows.map((r) => +r[2]).sort((a, b) => a - b);
    const t = totals[id];
    assert.equal(
      rows.reduce((n, r) => n + Number(r[8]), 0),
      t.wire,
    );
    const row = [
      label + " " + t.version.version + (id === "openinline" ? " preview" : ""),
      confirmed.length,
      unknown,
      confirmed.filter((r) => +r[2] <= 250).length,
      offers,
      Math.round(timings[255]) + " / " + Math.round(timings[486]) + " ms",
    ];
    assert.ok(page.includes("| " + row.join(" | ") + " |"), row.join(" | "));
  }
});

test("Markdown checkpoint results use the same 60 writing gaps", () => {
  const text = fs.readFileSync("docs/performance/markdown.md", "utf8");
  const data = fs
    .readFileSync("benchmarks/markdown/model-comparison.tsv", "utf8")
    .trimEnd()
    .split("\n")
    .slice(1)
    .map((l) => l.split("\t"));
  const models = new Set(data.map((r) => r[0]));
  assert.equal(models.size, 8);
  const gaps = new Set(data.map((r) => r[1]));
  assert.equal(gaps.size, 60);
  for (const name of models) {
    const rows = data.filter((r) => r[0] === name);
    assert.equal(rows.length, 60);
    assert.deepEqual(new Set(rows.map((r) => r[1])), gaps);
    const times = rows.map((r) => Number(r[4])).sort((a, b) => a - b);
    const cells = [
      name,
      rows.filter((r) => r[2] === "1").length,
      rows.filter((r) => r[3] === "1").length,
      Math.round((times[29] + times[30]) / 2) + " / " + Math.round(times[56]) + " ms",
    ];
    assert.ok(text.includes("| " + cells.join(" | ") + " |"), name);
  }
});

test("additional-language scorecard uses the same 27 cases for each model", () => {
  const rows = fs
    .readFileSync("benchmarks/preview-0.5/context-language.tsv", "utf8")
    .trimEnd()
    .split("\n")
    .slice(1)
    .map((line) => line.split("\t"));
  for (const [model, label] of [
    ["small", "1.5B 8-bit"],
    ["large", "7B 4-bit"],
  ]) {
    const scores = [];
    for (const language of ["typescript", "javascript", "python", "java"]) {
      const cases = rows.filter(
        (r) =>
          r[0] === "confirmation" && r[1] === model && r[2] === language && r[4] === "baseline",
      );
      assert.equal(cases.length, 27);
      assert.equal(new Set(cases.map((r) => r[3])).size, 27);
      assert.ok(cases.every((r) => ["passed", "failed"].includes(r[7])));
      scores.push(cases.filter((r) => r[7] === "passed").length);
    }
    checkSiteRow([label, ...scores]);
  }
});

test("local model comparison pairs modes on identical Go and Markdown gaps", () => {
  const dir = "benchmarks/preview-0.5/";
  const lines = fs
    .readFileSync(dir + "local-models.tsv", "utf8")
    .trimEnd()
    .split("\n")
    .slice(1);
  const markdown = require("../benchmarks/preview-0.5/fixtures.cjs").markdownCases();
  const ids = {
    go: require("../benchmarks/heldout/behavior/correctness-v1.json").map((row) => String(row.id)),
    markdown: markdown.map((row) => row.id),
  };
  const groups = new Map();
  for (const line of lines) {
    const [name, mode, language, id, grade, first, ready] = line.split("\t");
    const key = [name, mode, language].join("/");
    if (!groups.has(key)) groups.set(key, new Set());
    const seen = groups.get(key);
    assert.ok(
      !seen.has(id) && grade && Number.isFinite(Number(ready)) && Number(ready) > 0,
      key + "/" + id,
    );
    if (first) assert.ok(Number(first) <= Number(ready), key + "/" + id);
    seen.add(id);
  }
  const models = [
    ["Qwen2.5-Coder 1.5B Q8", ["fim"]],
    ["Qwen2.5-Coder 7B Q4", ["fim"]],
    ["Qwen3.5 4B Q6", ["fim", "responses", "example"]],
    ["Qwen3.5 9B Q4", ["fim", "responses", "example"]],
    ["Qwen3.5 Base 4B Q6", ["fim", "responses"]],
    ["Qwen3.5 Base 9B Q4", ["fim", "responses"]],
  ];
  for (const [model, modes] of models) {
    for (const mode of modes) {
      for (const [language, wanted] of Object.entries(ids)) {
        const key = [model, mode, language].join("/");
        assert.deepEqual(groups.get(key), new Set(wanted), key);
        groups.delete(key);
      }
    }
  }
  assert.equal(groups.size, 0);
});
