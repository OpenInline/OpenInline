const { test } = require("node:test");
const assert = require("node:assert/strict");
const { score } = require("../benchmarks/editing/score.cjs");
const { replay } = require("../benchmarks/editing/replay.cjs");
const apps = require("../benchmarks/editing/cases.cjs");

test("incremental Go programs accept the reference insertions and leave the finished file alone", () => {
  const results = replay();
  assert.equal(results.length, 40);
  assert.equal(results.filter((r) => r.quiet).length, 10);
  assert.equal(new Set(results.map((r) => r.id)).size, 40);
  for (const { steps, source } of apps) assert.equal(steps.at(-1).left, source);
});
test("developer experience accounting separates edits, rejected tails, and unsolicited code", () => {
  const rows = apps.flatMap((a) =>
    a.steps.map(({ id }) => ({
      id,
      text: "",
      requested: false,
      accepted: 0,
      retained: 0,
      invalid: false,
      unsupported: false,
    })),
  );
  Object.assign(rows[0], {
    text: "NewScanner(in)",
    requested: true,
    accepted: 11,
    retained: 10,
    ms: 120,
  });
  Object.assign(rows[3], { text: "if ok {}", requested: true, invalid: true });
  const s = score(rows);
  assert.equal(s.requests, 2);
  assert.equal(s.unhelpfulRequests, 1);
  assert.equal(s.partials, 1);
  assert.equal(s.revised, 1);
  assert.equal(s.retained, 10);
  assert.equal(s.dismissed, 11);
  assert.equal(s.invalid, 1);
  assert.equal(s.correctSilence, 9);
  assert.equal(s.unwantedAtEnd, 1);
  assert.equal(s.medianUsableMs, 120);
  assert.throws(() => score(rows.slice(1)), /Missing/);
});
