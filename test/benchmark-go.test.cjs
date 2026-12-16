const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  records,
  checkRow,
  checkSiteRow,
  highlightTable,
  passingVerdicts,
  inconclusive,
  gradedGoRows,
  nearestRank,
  tableContaining,
  tableRows,
} = require("./benchmark-data.cjs");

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
    if (run === "cpp15") {
      const guide = fs.readFileSync("docs/providers/index.md", "utf8");
      checkRow(guide, memory);
    }
    for (const suite of ["heldout", "go-editor", "go-typing"]) {
      const samples = rows.filter((r) => r.run === run && r.suite === suite);
      const previous = require("../benchmarks/" + suite + ".json").samples;
      const ids = (list) => list.map((r) => r.id);
      assert.deepEqual(ids(samples), ids(previous));
      const builds = (list) => list.filter((r) => r.build);
      assert.deepEqual(ids(builds(samples)), ids(builds(previous)));
      for (const r of builds(samples)) assert.match(r.build, /^(pass|fail|missing)$/);
      const latency = nearestRank(samples.map((r) => r.ms));
      const time = (p) => latency(p).toFixed(1) + " ms";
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
  const report = fs.readFileSync(dir + "model-comparison.md", "utf8");
  const groups = new Map();
  for (const row of records(dir + "model-comparison.tsv")) {
    if (!groups.has(row.model)) groups.set(row.model, []);
    groups.get(row.model).push(row);
  }
  assert.equal(groups.size, 8);
  for (const [model, rows] of groups) {
    const graded = gradedGoRows(rows, "v1_verdict");
    const correct = graded.filter((r) => passingVerdicts.has(r.v1_verdict));
    const unknown = graded.filter((r) => inconclusive.has(r.v1_verdict)).length;
    const fast = correct.filter((r) => Number(r.completion_ms) <= 250).length;
    const latency = nearestRank(rows.map((r) => r.completion_ms));
    const pair = latency(0.5).toFixed(1) + " / " + latency(0.95).toFixed(1);
    const counts = [model, correct.length, unknown, fast];
    // The full report also lists first-token time, offers, errors and peak memory.
    checkRow(report, [...counts, pair, /^\d+\.\d$/, /^\d+$/, /^\d+$/, /^\d+\.\d{2}$/]);
    checkSiteRow([...counts, pair + " ms", /^\d+\.\d{2} GB$/]);
  }
});

test("editor comparison reports the same frozen gaps for all four providers", () => {
  const dir = "benchmarks/heldout/editor/";
  const totals = JSON.parse(fs.readFileSync(dir + "summary.json", "utf8"));
  const page = tableContaining(
    fs.readFileSync("docs/performance/results.md", "utf8"),
    "OpenInline 0.4.0 preview",
  );
  const data = records(dir + "per-gap.tsv");
  const names = {
    openinline: "OpenInline",
    continue: "Continue",
    twinny: "Twinny",
    llama: "llama.vscode",
  };
  assert.equal(data.length, 4 * 512);
  for (const [id, label] of Object.entries(names)) {
    const rows = data.filter((r) => r.provider === id);
    const graded = gradedGoRows(rows, "v1_verdict");
    const confirmed = graded.filter((r) => passingVerdicts.has(r.v1_verdict));
    const unknown = graded.filter((r) => inconclusive.has(r.v1_verdict)).length;
    const offers = rows.filter(
      (r) => r.gap_insertion === "1" || r.changed_surrounding_text === "1",
    ).length;
    const latency = nearestRank(rows.map((r) => r.callback_ms));
    const t = totals[id];
    assert.equal(
      rows.reduce((n, r) => n + Number(r.completion_requests), 0),
      t.wire,
    );
    const row = [
      label + " " + t.version.version + (id === "openinline" ? " preview" : ""),
      confirmed.length,
      unknown,
      confirmed.filter((r) => +r.callback_ms <= 250).length,
      offers,
      Math.round(latency(0.5)) + " / " + Math.round(latency(0.95)) + " ms",
    ];
    checkRow(page, row);
  }
});

function goFimStats(rows, hasStability) {
  const graded = gradedGoRows(rows);
  const latency = nearestRank(rows.map((r) => r.completion_ms));
  const correct = graded.filter((r) => passingVerdicts.has(r.verdict));
  const unknown = graded.filter((r) => inconclusive.has(r.verdict));
  const deadlines = [];
  for (const r of graded) {
    const trials = [r.completion_ms, r.repeat2_ms, r.repeat3_ms].map(Number);
    assert.ok(trials.every((ms) => Number.isFinite(ms) && ms > 0));
    // All 1.5B repetitions matched. The 7B run also records stability per gap.
    if (hasStability) assert.ok(["0", "1"].includes(r.stable));
    if (r.stable !== "0" && passingVerdicts.has(r.verdict)) {
      deadlines.push(trials.sort((a, b) => a - b)[1]);
    }
  }
  const percentile = (p) => {
    const ms = latency(p);
    return (Math.round(ms * 10) / 10).toFixed(1) + " ms";
  };

  return {
    median: percentile(0.5),
    p95: percentile(0.95),
    passed: correct.length,
    unknown: unknown.length,
    by: (limit) => deadlines.filter((ms) => ms <= limit).length,
  };
}

test("Go FIM tables use all 512 latencies and stable three-run passes by deadline", () => {
  // Accept either precision notation while keeping model size and variant exact.
  const page = fs
    .readFileSync("docs/performance/go-fim.md", "utf8")
    .replace(/^(\|\s*[^|\n]+) Q([48])\b/gm, "$1 $2-bit");
  const guide = fs.readFileSync("docs/providers/index.md", "utf8");
  const reference = tableContaining(page, "Reference comparison");
  const suites = [
    {
      table: tableContaining(page, "Public 1.5B checkpoint"),
      suffix: "",
      labels: {
        community: "1.5B community 8-bit",
        "community-lora": "1.5B community 8-bit + LoRA",
        fused: "1.5B fused 8-bit",
        reference: "1.5B reference 8-bit",
        "reference-lora": "1.5B reference 8-bit + LoRA",
      },
      fused: { fused: "1.5B 8-bit" },
    },
    {
      table: tableContaining(page, "7B model"),
      suffix: "-7b",
      labels: {
        public4: "7B community 4-bit",
        "public4-lora": "7B community 4-bit + LoRA",
        public8: "7B community 8-bit",
        "public8-lora": "7B community 8-bit + LoRA",
        fused4: "7B fused 4-bit",
        fused8: "7B fused 8-bit",
        bf16: "7B fused BF16",
        ref8: "7B reference 8-bit",
        "ref8-lora": "7B reference 8-bit + LoRA",
      },
      fused: { fused4: "7B 4-bit", fused8: "7B 8-bit" },
    },
  ];
  for (const { table, suffix, labels, fused } of suites) {
    const checks = require(`../benchmarks/go-fim/checks${suffix}.json`);
    const results = records(`benchmarks/go-fim/go${suffix}.tsv`);
    assert.equal(results.length, Object.keys(labels).length * 512);
    for (const [id, label] of Object.entries(labels)) {
      const rows = results.filter((r) => r.model === id);
      const { median, p95, passed, unknown, by } = goFimStats(rows, suffix === "-7b");
      const check = checks[id];
      const peak = (check.peakGB ?? check.peakBytes / 1e9).toFixed(2) + " GB";
      const cells = [label, median, p95, passed, by(250), unknown];
      const isReference = id.startsWith("ref");
      if (suffix === "-7b" && !isReference) cells.push(peak);
      checkRow(isReference ? reference : table, cells);
      // The 1.5B fused result is also the common baseline in the reference table.
      if (id === "fused") checkRow(reference, cells);
      checkRow(page, [label, check.projectExact, check.humanEvalPassed]);

      const short = fused[id];
      if (short) {
        checkRow(page, [short, ...[150, 250, 300, 400, 500].map(by), passed]);
      }
      if (short || ["community", "public4", "public8"].includes(id)) {
        const model = short ? "OpenInline Go FIM" : "Qwen2.5-Coder";
        const size = suffix ? "7B" : "1.5B";
        const fourBit = id.endsWith("4");
        const disk = suffix ? (fourBit ? "4.28 GB" : "8.09 GB") : "1.64 GB";
        const name = short ? model + " " + size : model + " " + size + " Base";
        checkRow(guide, [name, "oMLX", fourBit ? "MLX 4-bit" : "MLX 8-bit", disk, peak]);
      }
    }
  }
});

test("0.8.1 Go scores include passing alternatives and account for all 107 cases", () => {
  const report = fs.readFileSync("benchmarks/preview-0.8/README.md", "utf8");
  const guide = fs.readFileSync("docs/performance/go-fim.md", "utf8");
  const readme = fs.readFileSync("README.md", "utf8");
  const highlights = highlightTable("1.5B Go Q8");
  const labels = {
    "Qwen2.5-Coder 1.5B 8-bit": "1.5B Base Q8",
    "Qwen2.5-Coder 7B 4-bit": "7B Base Q4",
    "OpenInline Go FIM 1.5B 8-bit": "1.5B Go Q8",
    "OpenInline Go FIM 7B 4-bit": "7B Go Q4",
  };
  const title = "| Model | Reference matches | Passing alternatives |";
  const block = report.split(/\r?\n\s*\r?\n/).find((part) => part.startsWith(title));
  assert.ok(block, "Missing 0.8.1 Go correctness table");
  const rows = tableRows(block).slice(2);
  assert.equal(rows.length, 4);
  assert.equal(new Set(rows.map(([model]) => model)).size, rows.length);
  for (const [model, reference, alternatives, misses, timely, median, p95] of rows) {
    const passed = Number(reference) + Number(alternatives);
    assert.equal(passed + Number(misses), 107, model);
    assert.ok(Number(timely) <= passed, model);
    checkRow(guide, [model, median, p95, passed, timely]);
    checkRow(highlights, [labels[model], timely, median]);
    if (model.startsWith("OpenInline Go FIM ")) {
      checkRow(readme, [model.slice("OpenInline Go FIM ".length), passed, timely, median]);
    }
  }
});

test("0.9.0 benchmarks separate eligible partial edits from synthetic Go selectors", () => {
  const report = fs.readFileSync("benchmarks/preview-0.9/README.md", "utf8");
  const guide = fs.readFileSync("docs/performance/reuse.md", "utf8");
  const models = tableRows(tableContaining(report, "Model")).slice(2);
  const live = tableRows(tableContaining(report, "Model or timing")).slice(2, 2 + models.length);
  const selectors = tableRows(tableContaining(report, "Two typed characters")).slice(2);
  const markdown = models.filter((row) => row[3] !== "—");
  assert.equal(models.length, 4);
  assert.equal(markdown.length, 2);
  assert.equal(selectors.length, 8);

  function total(rows, column, limit) {
    return rows.reduce((sum, row) => {
      const count = Number(row[column]);
      assert.ok(Number.isInteger(count) && count >= 0 && count <= limit);
      return sum + count;
    }, 0);
  }

  checkRow(guide, [
    "Go, passed the correctness checks",
    models.length * 99,
    total(models, 1, 99),
    total(models, 2, 99),
  ]);
  checkRow(guide, [
    "Markdown, judged usable in context",
    markdown.length * 78,
    total(markdown, 3, 78),
    total(markdown, 4, 78),
  ]);
  const perGroup = 12 * models.length;
  const perModel = 12 * selectors.length;
  const contexts = ["Type definition alone", "Definition and simple getters", "Go Related Types"];
  for (const [i, label] of contexts.entries()) {
    const matches = total(selectors, i + 1, perGroup);
    const liveTotal = live.reduce((sum, row) => {
      const [count, trials] = row[i + 1].split("/").map(Number);
      assert.equal(trials, perModel);
      assert.ok(Number.isInteger(count) && count >= 0 && count <= trials);
      return sum + count;
    }, 0);
    assert.equal(liveTotal, matches);
    checkRow(guide, [label, matches + "/" + perGroup * selectors.length]);
  }
});
