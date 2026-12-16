const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const {
  records,
  checkRow,
  passingVerdicts,
  gradedGoRows,
  markdownIds,
  nearestRank,
  tableContaining,
  highlightTable,
} = require("./benchmark-data.cjs");

const directory = "benchmarks/preview-0.6/";
const samples = records(directory + "callbacks.tsv");
const processes = records(directory + "processes.tsv");
const editor = readFileSync("docs/performance/results.md", "utf8");
const comparison = readFileSync("docs/performance/extensions.md", "utf8");

const sum = (rows, key) => rows.reduce((total, row) => total + Number(row[key]), 0);

function times(rows) {
  const latency = nearestRank(rows.map((row) => row.callback_ms));
  const percentile = (p) => Math.round(latency(p));
  return percentile(0.5) + " / " + percentile(0.95) + " ms";
}

function select(suite, model, provider, version) {
  const matches = (row) =>
    row.suite === suite &&
    row.model === model &&
    row.provider === provider &&
    row.version === version;
  const rows = samples.filter(matches);
  const blocks = processes.filter(matches);
  assert.equal(blocks.length, suite === "comparison" ? 1 : 2);
  for (const block of blocks) {
    const part = rows.filter((row) => row.block === block.block);
    assert.equal(part.length, Number(block.gaps));
    assert.equal(sum(part, "requests"), Number(block.requests));
    assert.ok(Number(block.host_samples) > 0 && Number(block.server_samples) > 0);
  }
  assert.equal(rows.length, sum(blocks, "gaps"));
  for (const row of rows) {
    assert.match(row.edit_sha256, /^[a-f0-9]{64}$/);
    assert.match(row.offered, /^[01]$/);
  }
  if (suite !== "md") {
    const graded = gradedGoRows(rows);
    assert.ok(graded.every((r) => r.verdict !== "requestError"));
  } else {
    assert.deepEqual(
      rows.map((row) => row.gap),
      markdownIds,
    );
    for (const row of rows)
      assert.match(row.verdict, /^(exact|usableAlternative|rejected|noSuggestion)$/);
  }
  return { rows, blocks };
}

function usage(rows, blocks) {
  const peak = (key) => Math.max(...blocks.map((row) => Number(row[key])));
  return [
    (sum(rows, "host_callback_cpu_ms") / rows.length).toFixed(2) + " ms",
    Math.round(peak("host_peak_bytes") / 1e6) + " MB",
    (sum(blocks, "server_cpu_ms") / rows.length).toFixed(1) + " ms",
    (peak("server_peak_bytes") / 1e9).toFixed(2) + " GB",
  ];
}

test("0.6.0 editor comparisons use every gap and the correct process windows", () => {
  assert.equal(samples.length, 4 * (512 + 120) + 4 * 512);
  assert.equal(processes.length, 20);
  for (const model of ["1.5B", "7B"]) {
    const label = model === "1.5B" ? "1.5B Q8" : "7B Q4";
    for (const suite of ["go", "md"]) {
      const language = suite === "go" ? "Go" : "Markdown";
      for (const version of ["0.5.2", "0.6.0"]) {
        const { rows, blocks } = select(suite, model, "openinline", version);
        const cells = [label, version];
        if (suite === "go") {
          const passed = rows.filter((row) => passingVerdicts.has(row.verdict));
          assert.ok(!rows.some((row) => row.verdict === "unverified"));
          cells.push(passed.length, passed.filter((row) => row.callback_ms <= 250).length);
        } else {
          const exact = rows.filter((row) => row.verdict === "exact").length;
          cells.push(
            exact,
            exact + rows.filter((row) => row.verdict === "usableAlternative").length,
          );
        }
        checkRow(editor, [...cells, sum(rows, "offered"), times(rows)]);
        checkRow(editor, [language, label, version, ...usage(rows, blocks)]);
      }
    }
  }
});

test("the current four-provider table uses the same Go checks and timing boundary", () => {
  const current = tableContaining(comparison, "OpenInline 0.6.0 preview");
  for (const [key, name, version] of [
    ["openinline", "OpenInline", "0.6.0"],
    ["twinny", "Twinny", "4.3.28"],
    ["continue", "Continue", "2.0.0"],
    ["llama", "llama.vscode", "0.0.80"],
  ]) {
    const { rows, blocks } = select("comparison", "1.5B", key, version);
    const confirmed = rows.filter((row) => passingVerdicts.has(row.verdict));
    const label = name + " " + version + (key === "openinline" ? " preview" : "");
    checkRow(current, [
      label,
      confirmed.length,
      rows.filter((row) => row.verdict === "unverified").length,
      confirmed.filter((row) => row.callback_ms <= 250).length,
      sum(rows, "offered"),
      times(rows),
    ]);
    checkRow(comparison, [name, sum(rows, "requests"), ...usage(rows, blocks)]);
  }
});

test("both releases returned the same edits for each version-comparison gap", () => {
  for (const model of ["1.5B", "7B"]) {
    const edits = (version) =>
      samples
        .filter(
          (row) => row.suite !== "comparison" && row.version === version && row.model === model,
        )
        .map(({ suite, gap, edit_sha256, verdict }) => [suite, gap, edit_sha256, verdict]);
    assert.deepEqual(edits("0.5.2"), edits("0.6.0"));
  }
});

test("Go lookup and cancellation results cover both trial orders", () => {
  const lookups = records(directory + "lookups.tsv");
  const cancelled = records(directory + "cancel.tsv");
  assert.equal(lookups.length, 720);
  assert.equal(sum(lookups, "snippet"), lookups.length);
  assert.equal(sum(lookups, "timeouts"), 0);
  for (const version of ["0.5.2", "0.6.0"]) {
    const trials = cancelled.filter((row) => row.version === version);
    assert.equal(trials.length, 48);
    assert.equal(sum(trials, "offered"), 0);
    assert.equal(sum(trials, "sent"), version === "0.5.2" ? 48 : 0);
  }
  for (const size of ["32", "256", "480"]) {
    const cells = [size + " KiB"];
    for (const lookup of ["fresh", "cached"]) {
      for (const version of ["0.5.2", "0.6.0"]) {
        const cases = lookups.filter(
          (r) => r.kib === size && r.lookup === lookup && r.version === version,
        );
        assert.equal(cases.length, 60);
        assert.equal(cases.filter((r) => r.run === "1").length, 30);
        assert.equal(sum(cases, "hits"), lookup === "cached" ? 60 : 0);
        const ms = cases.map((r) => +r.ms).sort((a, b) => a - b);
        cells.push(ms[29].toFixed(2) + " ms");
      }
    }
    checkRow(editor, cells);
  }
});

test("stream timings are medians of the paired replay batches", () => {
  const stream = records(directory + "stream.tsv");
  assert.equal(stream.length, 200);
  for (const events of [16, 64, 128, 512, 1024]) {
    const rows = stream.filter((r) => +r.events === events);
    const times = ["0.5.2", "0.6.0"].map((version) => {
      const ms = rows
        .filter((r) => r.version === version)
        .map((r) => +r.elapsed_ms)
        .sort((a, b) => a - b);
      assert.equal(ms.length, 20);
      return ((ms[9] + ms[10]) / 2).toFixed(2) + " ms";
    });
    checkRow(editor, [
      events.toLocaleString("en-US"),
      Number(rows[0].characters).toLocaleString("en-US"),
      ...times,
    ]);
  }
});

test("rapid typing replays the original 48 cases with four calls each", () => {
  const rows = records(directory + "typing.tsv");
  const ids = require("../benchmarks/go-typing.json").samples.map((row) => row.id);
  assert.equal(rows.length, 4 * ids.length);

  for (const model of ["1.5B", "7B"]) {
    for (const version of ["0.5.2", "0.6.0"]) {
      const cases = rows.filter((r) => r.model === model && r.version === version);
      assert.deepEqual(
        cases.map((row) => +row.gap),
        ids,
      );
      for (const row of cases) {
        assert.equal(Number(row.fresh) + Number(row.stream) + Number(row.cache), 4);
        assert.equal(+row.late, 0);
      }
      const ms = cases.map((r) => Number(r.final_ms)).sort((a, b) => a - b);
      checkRow(editor, [
        model === "1.5B" ? "1.5B Q8" : "7B Q4",
        version,
        sum(cases, "fresh"),
        sum(cases, "stream"),
        sum(cases, "cache"),
        sum(cases, "final_offer"),
        ms[23].toFixed(1) + " / " + ms[45].toFixed(1) + " ms",
      ]);
    }
  }
});

test("Java and Markdown highlights use the recorded timings and writing scores", () => {
  const timings = highlightTable("1.5B Java Q8");
  const java = require("../benchmarks/languages/java-fim.json").live;
  for (const name of ["1.5B Java Q8", "7B Java Q4", "7B Java Q8"]) {
    const { medianMs, peakGB } = java[name];
    checkRow(timings, [name, medianMs + " ms", peakGB.toFixed(2) + " GB"]);
  }

  const writing = require("../benchmarks/markdown/fim-1.5b.json").writing108;
  const markdown = highlightTable("1.5B Markdown Q8");
  for (const [name, row] of [
    ["1.5B Base Q8", writing.base],
    ["1.5B Markdown Q8", writing["MLX-8bit"]],
    ["7B Base + Markdown LoRA", writing.seven],
  ]) {
    checkRow(markdown, [name, row.useful, row.factualFlags]);
  }
});
