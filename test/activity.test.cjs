const { test } = require("node:test");
const assert = require("node:assert/strict");
const { CompletionDetails } = require("../out/details");
const { Metrics } = require("../out/metrics");
const { dashboardHtml, tabs } = require("../out/dashboard");

test("history follows request order through eviction, late completion, pause and resize", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const stats = new Metrics();
  const history = stats.activity;
  history.resize(2);
  const old = new CompletionDetails();
  history.start("one", "go", old);
  const pending = new CompletionDetails();
  history.start("two", "markdown", pending);
  now = 35;
  history.pause();
  const frozen = history.rows();
  assert.equal(frozen[0].elapsed, 35);
  now = 80;
  pending.source = "stream";
  pending.outcome = "Offered";
  pending.stop = "sentence";
  pending.finish();
  history.start("three", "go", new CompletionDetails());
  old.finish();
  assert.deepEqual(history.rows(), frozen);
  assert.equal(history.rows()[0].outcome, "Pending");
  assert.equal(history.rows()[0].elapsed, 35);
  history.resume();
  const live = history.rows();
  assert.deepEqual(
    live.map((row) => row.model),
    ["three", "two"],
  );
  assert.equal(live[1].elapsed, 80);
  assert.equal(live[1].reason, "Sentence boundary");
  assert.equal(live[1].source, "Reused stream");
  history.pause();
  history.resize(1);
  assert.equal(history.rows().length, 1);
  history.resume();
  history.resize(100);
  assert.deepEqual(
    history.rows().map((row) => row.model),
    ["three"],
  );
  for (let i = 0; i < 110; i++) history.start(String(i), "go", new CompletionDetails());
  assert.equal(history.rows().length, 100);
  assert.equal(history.rows().at(-1).model, "10");
});

test("recent activity hides cancellations, escapes IDs and stays outside session exports", () => {
  const stats = new Metrics();
  const activity = stats.activity;
  activity.resize(10);
  const before = stats.anonymized();
  const add = (outcome, stop) => {
    const details = new CompletionDetails();
    activity.start("private<&>", "lang<ScRiPt>", details);
    details.outcome = outcome;
    details.stop = stop;
    details.finish();
  };
  const render = (showCancelled = false) =>
    dashboardHtml(stats, { tab: "Recent Activity", showCancelled });
  add("Cancelled");
  assert.match(render(), /All recent attempts were cancelled/);
  assert.match(render(true), /<strong>Cancelled/);
  add("No insertion", "server");
  add("No insertion", "suffix");
  add("HTTP 429");
  const html = render();
  assert.match(html, /Show cancelled \(1\)/);
  assert.doesNotMatch(html, /<strong>Cancelled|<script|private</i);
  assert.ok(html.includes("<bdi>private&lt;&amp;&gt;</bdi>"));
  assert.ok(html.includes("<bdi>lang&lt;ScRiPt&gt;</bdi>"));
  assert.match(html, /HTTP 429/);
  assert.match(html, /Server returned no usable text/);
  assert.match(html, /Overlap with text after the cursor/);
  assert.deepEqual(stats.anonymized().groups, before.groups);
  assert.deepEqual(stats.anonymized().totals, before.totals);
  assert.doesNotMatch(
    JSON.stringify([stats.snapshot(), stats.anonymized(), stats.summary()]),
    /private|script|429|started|activity|Overlap with text/i,
  );
  activity.pause();
  activity.clear();
  assert.equal(activity.paused, false);
  assert.match(render(true), /No recent attempts/);
});

test("tabs render only the chosen view and offer session management without scripts", () => {
  const stats = new Metrics();
  const markers = ["Acceptance rate", "Pause updates", "Most recently used", "Stopping reasons"];
  for (const [i, tab] of tabs.entries()) {
    const html = dashboardHtml(stats, { tab, sort: "Most recently used", showCancelled: false });
    assert.deepEqual(
      markers.filter((marker) => html.includes(marker)),
      [markers[i]],
    );
    assert.equal(html.match(/aria-current="page"/g).length, 1);
    assert.match(html, /command:openInline.exportStats/);
    assert.match(html, /command:openInline.resetStats/);
    assert.doesNotMatch(html, /<script|https?:/);
    const commands = Array.from(
      html.matchAll(/href="command:openInline.dashboardAction\?([^"]+)"/g),
      (m) => JSON.parse(decodeURIComponent(m[1]))[0],
    );
    assert.deepEqual(commands.slice(0, 4), tabs);
  }
});

test("lookup outcome and time belong only to the attempt that performed the lookup", () => {
  const stats = new Metrics();
  const details = new CompletionDetails();
  stats.activity.resize(10);
  stats.activity.start("local", "java", details);
  details.recordLookup(6.25, true);
  details.outcome = "Offered";
  details.finish();
  details.recordLookup(30, false);
  assert.match(details.describe(), /Related code found in 6.3 ms/);
  assert.match(dashboardHtml(stats, { tab: "Recent Activity" }), /Related code found in 6.3 ms/);
  const next = new CompletionDetails();
  assert.doesNotMatch(next.describe(), /related code/i);
  next.recordLookup(15, false);
  assert.match(next.describe(), /No related code in 15.0 ms/);
});
