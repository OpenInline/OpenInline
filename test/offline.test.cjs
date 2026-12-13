const { test } = require("node:test");
const assert = require("node:assert/strict");
const { examples, processParts } = require("../benchmarks/preview-0.8/silence.cjs");
const { replay } = require("../benchmarks/preview-0.8/typing.cjs");
const { load } = require("./load-module.cjs");
const { outputLimit } = require("../out/output");
const { contextFor } = require("../benchmarks/preview-0.8/replay.cjs");

test("duplicate filters preserve the distinct paired insertion even across chunk boundaries", () => {
  assert.equal(new Set(examples.map((c) => c.id)).size, 180);
  for (const c of examples) {
    for (const source of [c.source, c.control]) assert.equal(source.split("<gap>").length, 2, c.id);
    for (const split of [(text) => [text], (text) => [...text]]) {
      assert.equal(processParts(c.language, c.control, split(c.answer)), c.answer, c.id);
      if (c.category === "duplicate") {
        assert.equal(processParts(c.language, c.source, split(c.probe)), "", c.id);
      }
    }
  }
});

test("automatic handoff saves compatible work, bounds wrong guesses and handles corrections", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  for (const kind of ["match", "mismatch", "pause", "backspace"]) {
    const opts = { kind, pace: 80, lag: 6 };
    const base = await replay(t.mock.timers, opts);
    const trial = await replay(t.mock.timers, { ...opts, handoff: true });
    assert.ok(trial.starts <= base.starts);
    assert.ok(trial.elapsed <= base.elapsed + 8);
    if (kind === "match") {
      assert.equal(base.starts, 4);
      assert.equal(trial.starts, 1);
    }
  }
});

test("stream context is prepared once and trailing chunks do no work after a stop", () => {
  let preparations = 0;
  const fim = require("../out/fim");
  const { completionStream } = load("completion", {
    "./fim": {
      ...fim,
      codeContext(...args) {
        preparations++;
        return fim.codeContext(...args);
      },
    },
  });
  const gap = { left: "package p\n" + "// x\n".repeat(1200) + "func f() {\n\t", right: "\n}" };
  const append = completionStream(gap, "auto", "go");
  for (let i = 0; i < 512; i++) append("x");
  assert.equal(preparations, 1);
  const limited = append("x".repeat(outputLimit));
  assert.equal(limited.reason, "limit");
  assert.equal(limited.text.length, outputLimit);
  for (let i = 0; i < 512; i++) assert.equal(append("drain"), limited);
});

test("the context pilot retains declarations and new statements", () => {
  for (const left of ["func decode(", "type Item struct {", "package sample\n\t", "import ("])
    assert.equal(contextFor({ left }), "responsive");
  for (const left of ["return value.", "x := fn(", "sum = a + "])
    assert.equal(contextFor({ left }), "compact");
});

test("selector probes compare identical gaps without sending method bodies", () => {
  const { cases } = require("../benchmarks/preview-0.8/live.cjs");
  const rows = cases("selectors");
  assert.equal(new Set(rows.map((r) => r.id)).size, 72);
  for (let i = 0; i < rows.length; i += 3) {
    const group = rows.slice(i, i + 3);
    assert.ok(group.every((r) => r.source === group[0].source && r.expected === group[0].expected));
    assert.ok(group.every((r) => !r.snippets.some((s) => s.text.includes("body-marker"))));
  }
});

test("generic and Rust rules preserve complete reference and alternative insertions", () => {
  const cases = require("../benchmarks/preview-0.8/rust.json");
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
  for (const row of cases) {
    for (const text of [row.answer, row.alternative]) {
      assert.equal(processParts("generic", row.source, [...text]), text, row.id);
      assert.equal(processParts("rust", row.source, [...text]), text, row.id);
    }
  }
});

test("abstention scoring separates empty generations, filtered text, and false silence", () => {
  const { inputs, score } = require("../benchmarks/preview-0.8/abstention.cjs");
  const rows = inputs().map(({ id }) => ({ id, chunks: [] }));
  assert.equal(rows.length, 120);
  assert.throws(() => score([...rows, rows[0]]), /duplicate/);
  assert.throws(() => score(rows.slice(1)), /incomplete/);
  rows[0].error = "timeout";
  assert.throws(() => score(rows), /failed/);
  delete rows[0].error;
  rows[0].chunks = ["<|endoftext|>"];
  rows[1].chunks = ["Riley"];
  const totals = score(rows);
  assert.equal(totals.unsupported.rawSilent, 19);
  assert.equal(totals.unsupported.editorSilent, 20);
  assert.equal(totals.unsupported.both, 1);
  assert.equal(totals["finished-sentence"].controlOffered, 0);
  assert.equal(totals["finished-function"].both, 0);
});
