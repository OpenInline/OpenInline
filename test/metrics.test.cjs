const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Metrics } = require("../out/metrics");
const { dashboardHtml } = require("../out/dashboard");

test("numeric snapshots preserve precision and cannot change session totals", () => {
  const metrics = new Metrics();
  metrics.networkMs = 6.75;
  metrics.offer(13, "fresh", 8);
  const totals = metrics.snapshot();

  assert.equal(totals.networkMs, 6.75);
  assert.equal(totals.offeredChars, 8);
  assert.ok(Object.values(totals).every(Number.isFinite));
  assert.match(metrics.summary(), /networkMs 7/);

  metrics.offer(11);
  assert.equal(totals.offered, 1);
  totals.offeredChars = 0;
  assert.equal(metrics.snapshot().offeredChars, 8);
});

test("rolling nearest-rank percentiles expire old samples and never render disabled data", () => {
  const m = new Metrics();
  assert.equal(m.percentile(0.5), undefined);
  for (let i = 1; i <= 110; i++) m.offer(i);
  assert.equal(m.percentile(0.5), 60);
  assert.equal(m.percentile(0.95), 105);
  m.accepted = 55;
  m.calls = 200;
  m.cancelled = 20;
  m.cache = 8;
  assert.match(dashboardHtml(m), /50.0%/);
  assert.match(dashboardHtml(m), /10.0%/);
  assert.match(dashboardHtml(m), /Cache hits<\/dt><dd>8/);
  assert.doesNotMatch(dashboardHtml(), /105.0 ms|Cache hits/);
  assert.doesNotMatch(dashboardHtml(m), /<script|https?:/);
});

test("metrics keep per-path timing windows and aggregate counts only", () => {
  const m = new Metrics();
  for (let i = 0; i < 110; i++) m.first(i);
  m.offer(15, "stream", 3);
  m.offer(9, "cache", 4);
  m.stopped("marker");
  assert.equal(m.offeredChars, 7);
  assert.match(dashboardHtml(m), /59[.]0 ms/);
  assert.match(dashboardHtml(m), /Stop · marker<\/dt><dd>1/);
  assert.doesNotMatch(dashboardHtml(), /Stop · marker|59[.]0 ms/);
});
