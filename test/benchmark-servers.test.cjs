const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { records, tableRows, checkRow, checkSiteRow } = require("./benchmark-data.cjs");

test("stock server comparisons agree with all 512 gaps and 144 follow-ups per run", () => {
  const memory = require("../benchmarks/heldout/server-memory.json");
  function load(name) {
    return records("benchmarks/heldout/" + name + ".tsv", (value, field) => {
      if (field === "run") return value;
      return value === "" ? null : Number(value);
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
      checkRow(doc, cells);
    }
  }
});

test("published stock benchmark totals and percentiles agree with every recorded sample", () => {
  const doc = fs.readFileSync("benchmarks/README.md", "utf8");
  const rows = tableRows(doc).filter(
    (row) => row.length === 5 && /^\[.+?\]\(([-\w]+\.json)\)$/.test(row[0]),
  );
  assert.equal(rows.length, 7);
  for (const [link, exact, matches, first, timing] of rows) {
    const file = link.slice(link.lastIndexOf("(") + 1, -1);
    const numbers = [exact, matches, first, ...timing.split("/")];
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
  const rows = records("benchmarks/heldout/llama.tsv", Number);
  for (const [id, row] of rows.entries()) {
    assert.equal(row.gap, id);
    assert.ok(Object.values(row).every(Number.isFinite));
    assert.ok(row.matched <= row.parsed);
  }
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
    checkRow(doc, line);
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
    checkRow(doc, [
      name,
      n,
      `${count(5)} → ${count(6)}`,
      `${count(7)} → ${count(8)}`,
      `${median(3)} → ${median(4)} ms`,
    ]);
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
