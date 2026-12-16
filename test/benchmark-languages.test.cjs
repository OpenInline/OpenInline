const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  records,
  checkRow,
  checkSiteRow,
  nearestRank,
  tableContaining,
  markdownIds,
  tableRows,
} = require("./benchmark-data.cjs");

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
    checkRow(doc, [model, ...scores, exact]);
  }
});

test("Markdown FIM 7B scores match the release counts and public prompt categories", () => {
  const page = fs.readFileSync("docs/performance/markdown.md", "utf8");
  const scores = require("../benchmarks/markdown/fim-7b.json");
  const prompts = ["cases", "passages", "holdout"].flatMap((file) =>
    require(`../benchmarks/markdown/${file}.json`),
  );
  const prose = prompts.filter((row) => ["passage", "prose"].includes(row.kind)).length;
  const table = tableContaining(page, "Same base with Markdown LoRA");
  checkRow(table, [
    "Model",
    `Useful / ${prompts.length}`,
    `Prose and passages / ${prose}`,
    `Structure and facts / ${prompts.length - prose}`,
  ]);
  for (const [name, row] of [
    ["Qwen2.5-Coder 7B Base, MLX 8-bit", scores.base],
    ["Same base with Markdown LoRA", scores.adapter],
    ["Fused Markdown MLX 8-bit", scores.fused8],
    ["Fused Markdown MLX 4-bit", scores.fused4],
  ]) {
    const structureAndFacts = row.useful - row.proseAndPassages;
    checkRow(table, [name, row.useful, row.proseAndPassages, structureAndFacts]);
    if (row.structure !== undefined) assert.equal(row.structure + row.facts, structureAndFacts);
  }

  const { adapterOnly, baseOnly } = scores.paired;
  assert.equal(scores.adapter.useful - scores.base.useful, adapterOnly - baseOnly);
  assert.ok(page.includes(`gained ${adapterOnly} useful completions and lost ${baseOnly}`));
  for (const kind of ["structure", "facts"]) {
    const count = prompts.filter((row) => row.kind === kind).length;
    assert.ok(
      page.includes(`${scores.base[kind]}/${count} to ${scores.adapter[kind]}/${count}`),
      kind,
    );
  }

  const { missing, conflict } = scores.unresolved;
  const total = missing.prompts + conflict.prompts;
  assert.ok(
    page.includes(
      `offered text on ${total - missing.silent - conflict.silent} of ${total} prompts`,
    ),
  );
});

test("Markdown benchmark tables match the recorded model and switching runs", () => {
  const page = fs.readFileSync("docs/performance/markdown.md", "utf8");
  const read = (name) => records("benchmarks/markdown/" + name + ".tsv");

  function timing(rows) {
    const latency = nearestRank(rows.map((r) => r.ms));
    const percentile = (p) => Math.round(latency(p));
    return [percentile(0.5) + " ms", percentile(0.95) + " ms"];
  }

  const scores = read("qwen7");
  // Peak footprint was recorded per server run in the original benchmark report.
  const report = tableRows(fs.readFileSync("benchmarks/markdown/qwen7.md", "utf8"));
  assert.equal(scores.length, 360);
  for (const model of ["1.5B 8-bit", "7B 4-bit", "7B 8-bit"]) {
    const rows = scores.filter((r) => r.run === model.replace(" ", "-"));
    assert.equal(rows.length, markdownIds.length);
    assert.deepEqual(new Set(rows.map((r) => r.id)), new Set(markdownIds), model);
    assert.ok(rows.every((r) => ["exact", "alternate", "none", "reject"].includes(r.grade)));
    const recorded = report.filter((row) => row[0].startsWith("[" + model + "]("));
    assert.equal(recorded.length, 1, model);
    const peak = recorded[0].at(-1);
    assert.match(peak, /^\d+\.\d{2} GB$/);
    const usable = rows.filter((r) => ["exact", "alternate"].includes(r.grade)).length;
    checkRow(page, [model, usable, ...timing(rows), peak]);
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
    checkRow(page, [target + " → " + target, ...timing(same)]);
    checkRow(page, [other + " → " + target, ...timing(switched)]);
  }
  const memory = read("switching-memory");
  assert.equal(memory.length, 6);
  const peak = Math.max(...memory.map((r) => Number(r.peak)));
  assert.ok(page.includes(`**${peak.toFixed(2)} GB**`));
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
    checkRow(text, cells);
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

test("Java FIM tables distinguish source matches, timed matches and passing alternatives", () => {
  const page = fs.readFileSync("docs/performance/java-fim.md", "utf8");
  const scores = require("../benchmarks/languages/java-fim.json");
  checkRow(page, [
    "MLX model",
    "Matches / " + scores.liveGaps,
    "≤150 ms",
    "≤250 ms",
    "≤500 ms",
    "Median",
    "P95",
    "Peak",
  ]);
  checkRow(page, [
    "MLX model",
    "Reference matches",
    "Other passing solutions",
    "Passed / " + scores.executableGaps,
  ]);
  const replay = tableContaining(page, "Q8 model");

  for (const [size, row] of Object.entries(scores.replay)) {
    const { base, adapter, gains, losses, baseErrors, adapterErrors } = row;
    assert.equal(base + gains - losses, adapter);
    checkRow(replay, [size, base, adapter, gains, losses, baseErrors, adapterErrors]);
  }

  for (const [name, row] of Object.entries(scores.live)) {
    const { exact, by150, by250, by500, medianMs, p95Ms, peakGB } = row;
    assert.ok(by150 <= by250 && by250 <= by500 && by500 <= exact && exact <= scores.liveGaps);
    checkRow(page, [
      name,
      exact,
      by150,
      by250,
      by500,
      medianMs + " ms",
      p95Ms + " ms",
      peakGB.toFixed(2) + " GB",
    ]);
    assert.equal(row.executableExact + row.otherPassing, row.passed);
    checkRow(page, [name, row.executableExact, row.otherPassing, row.passed]);
  }
});
