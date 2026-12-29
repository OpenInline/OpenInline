const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { records, checkRow, highlightTable } = require("./benchmark-data.cjs");

const go = require("../benchmarks/release-0.11/go.json");
const java = require("../benchmarks/release-0.11/java.json");
const markdown = require("../benchmarks/release-0.11/markdown.json");
const editor = require("../benchmarks/release-0.11/editor.json");

function label(key, fused = "Fused") {
  const [size, format] = key.split("-");
  const bits = format.slice(-1);
  const variant = format.startsWith("lora")
    ? "Q" + bits + " + LoRA"
    : (format.startsWith("base") ? "Base" : fused) + " Q" + bits;
  return size.toUpperCase() + " " + variant;
}

const ms = (value) => value.toFixed(1) + " ms";
const gb = (value) => value.toFixed(2) + " GB";
const guide = (name) => readFileSync("docs/performance/" + name + ".md", "utf8");

test("0.11.0 timings include all requests, even when usage is unavailable", () => {
  const source = records("benchmarks/release-0.11/timings.tsv");
  const sets = {
    go: [go, { go: 512, repeat2: 107, repeat3: 107 }],
    java: [java, { natural: 512, functional: 160 }],
    markdown: [markdown, { writing: 600, public: 90, stress: 20 }],
  };
  const expected = new Map();
  for (const [language, [models, workloads]] of Object.entries(sets)) {
    assert.equal(Object.keys(models).length, language === "go" ? 13 : 12);
    for (const [config, scores] of Object.entries(models)) {
      for (const [workload, n] of Object.entries(workloads)) {
        expected.set([language, config, workload].join("/"), n);
      }
      const first = source.find((r) => r.language === language && r.config === config);
      assert.equal(first.workload, Object.keys(workloads)[0]);
      assert.equal(scores.offered, Number(first.offered));
      assert.ok(Math.abs(scores.median - Number(first.median_ms)) <= 0.051);
      assert.ok(Math.abs(scores.p95 - Number(first.p95_ms)) <= 0.051);
      assert.equal(scores.peakGB, Number(((Number(first.peak_mib) * 2 ** 20) / 1e9).toFixed(2)));
    }
  }
  let receipts = 0;
  for (const row of source) {
    const key = [row.language, row.config, row.workload].join("/");
    assert.equal(Number(row.n), expected.get(key), key);
    expected.delete(key);
    assert.equal(row.errors, "0");
    assert.ok(Number(row.receipts) <= Number(row.n));
    receipts += Number(row.receipts);
    assert.ok(
      Number(row.median_ms) <= Number(row.p95_ms) && Number(row.p95_ms) <= Number(row.p99_ms),
    );
  }
  assert.equal(expected.size, 0);
  assert.equal(receipts, 19948);
});

test("0.11.0 Go deadlines count stable, verified insertions", () => {
  const page = guide("go-fim");
  const overview = highlightTable("1.5B Go Q8");
  const readme = readFileSync("README.md", "utf8");
  for (const [k, r] of Object.entries(go)) {
    assert.equal(r.unstable, 0);
    assert.equal(r.reference + r.other, r.passed);
    const counts = [r.by150, r.by250, r.by300, r.by400, r.by500, r.passed];
    assert.deepEqual(
      counts,
      [...counts].sort((a, b) => a - b),
    );
    assert.equal(r.unresolved, 0);
    assert.equal(r.scopeChecks.length, r.frozenUnresolved);
    assert.equal(r.frozenPasses + r.scopeChecks.filter(([, passed]) => passed).length, r.passed);
    assert.ok(r.passed <= 107);
    if (k === "7b-prior4") continue;
    checkRow(page, [label(k), r.passed, r.by250, ms(r.median), ms(r.p95), gb(r.peakGB)]);
    if (k.includes("fused")) checkRow(page, [label(k), ...counts]);
    if (["1.5b-base8", "1.5b-fused8", "7b-base4", "7b-fused4"].includes(k))
      checkRow(overview, [label(k, "Go"), r.by250, ms(r.median)]);
    if (["1.5b-fused8", "7b-fused4", "7b-fused8"].includes(k))
      checkRow(readme, [label(k).replace("Fused Q", "") + "-bit", r.passed, r.by250, ms(r.median)]);
  }
});

test("0.11.0 Java source matches and executable passes use separate denominators", () => {
  const page = guide("java-fim");
  const overview = highlightTable("1.5B Java Q8");
  for (const [k, r] of Object.entries(java)) {
    const fn = r.functional;
    assert.equal(r.n, 512);
    assert.equal(fn.n, 160);
    assert.equal(fn.reference + fn.other, fn.passed);
    checkRow(page, [
      label(k),
      r.exact,
      r.by250,
      r.parseErrors,
      ms(r.median),
      ms(r.p95),
      gb(r.peakGB),
    ]);
    checkRow(page, [label(k), fn.reference, fn.other, fn.passed, fn.by250]);
    if (["1.5b-fused8", "7b-fused4", "7b-fused8"].includes(k))
      checkRow(overview, [label(k, "Java"), ms(r.median), gb(r.peakGB)]);
  }
});

test("0.13.0 TypeScript benchmarks separate edit matches, TSX and passing alternatives", () => {
  const results = require("../benchmarks/release-0.13/typescript.json");
  const page = guide("typescript-fim");
  const overview = highlightTable("1.5B TypeScript Q8");
  assert.equal(Object.keys(results).length, 12);

  for (const [key, { natural, functions, context, peakGB }] of Object.entries(results)) {
    assert.equal(natural.n, 512);
    assert.equal(natural.typescript + natural.tsx, natural.exact);
    assert.equal(functions.n, 160);
    assert.equal(functions.exact + functions.alternatives, functions.passed);

    const base = results[key.replace(/lora|fused/, "base")];
    assert.equal(natural.exact - base.natural.exact, natural.gained - natural.lost);
    checkRow(page, [
      label(key),
      natural.exact,
      natural.by250,
      ms(natural.medianMs),
      ms(natural.p95Ms),
      gb(peakGB),
    ]);
    checkRow(page, [
      label(key),
      natural.typescript,
      natural.tsx,
      functions.passed,
      functions.alternatives,
    ]);
    checkRow(page, [
      label(key),
      context.before + context.after,
      context.intactStops,
      context.missingStops,
    ]);
    if (["1.5b-base8", "1.5b-fused8", "7b-base4", "7b-fused4"].includes(key)) {
      checkRow(overview, [label(key, "TypeScript"), functions.passed, ms(natural.medianMs)]);
    }
  }
});

test("0.11.0 Markdown prose, evidence, formatting and public cases stay distinct", () => {
  const page = guide("markdown");
  const overview = highlightTable("1.5B Markdown Q8");
  for (const [k, r] of Object.entries(markdown)) {
    assert.equal(r.n, 72 + 132 + 12 + 192 + 192);
    assert.equal(r.public.n, 90);
    assert.ok(r.useful + r.silent + r.flags <= 72);
    assert.ok(r.format <= r.formatOffers && r.formatOffers <= 132);
    assert.ok(r.supported <= 192 && r.unsupported <= 192);
    checkRow(page, [label(k), r.useful, r.flags, ms(r.proseMedian), gb(r.peakGB)]);
    checkRow(page, [label(k), r.supported, r.unsupported, r.format, ms(r.median), ms(r.p95)]);
    if (["1.5b-base8", "1.5b-fused8", "7b-fused4", "7b-fused8"].includes(k))
      checkRow(overview, [label(k, "Markdown"), r.useful, r.flags]);
  }
});

test("0.11.0 VS Code switching separates initial loads from warm requests", () => {
  for (const [key, name] of Object.entries({
    small: "All 1.5B Q8",
    mixed: "1.5B Q8 Go, 7B Q4 Java and Markdown",
    large: "All 7B Q8",
  })) {
    const r = editor[key];
    assert.equal(r.stale, 0);
    assert.equal(r.cancelled, r.interruptions);
    assert.equal(r.offers, r.undo);
    const seconds = (value) => (value / 1000).toFixed(2);
    const range = seconds(Math.min(...r.coldMs)) + "–" + seconds(Math.max(...r.coldMs)) + " s";
    checkRow(guide("index"), [name, gb(r.peakGB), range, ms(r.warmMedian), ms(r.warmP95)]);
  }
});
