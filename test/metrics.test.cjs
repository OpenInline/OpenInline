const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Metrics } = require("../out/metrics");
const { dashboardHtml, sortModes } = require("../out/dashboard");

const models = (stats, sort = sortModes[0]) =>
  dashboardHtml(stats, { tab: "Models & Languages", sort });

test("the dashboard groups offers by exact model and language and keeps labels out of snapshots", () => {
  const m = new Metrics();
  const model = "small<&><script>alert(1)</script>";
  const go = m.recordCall(model, "go");
  const md = m.recordCall(model, "markdown");
  const other = m.recordCall("large", "go");
  assert.equal(m.recordCall(model, "go"), go);
  for (const elapsed of [150, 250, 500, 501]) go.offer(elapsed);
  md.offer(12, "cache");
  m.acceptOffer(6, go.id);
  assert.equal(m.acceptedChars, 6);
  assert.equal(go.accepted, 1);
  assert.equal(md.accepted + other.accepted, 0);
  assert.deepEqual([...go.deadlines.values()], [1, 2, 3]);
  assert.equal(go.percentile(0.95), 501);
  assert.equal(md.percentile(0.5, "fresh"), undefined);
  const html = models(m);
  assert.match(html, /small&lt;&amp;&gt;&lt;script&gt;/);
  assert.match(html, /25\.0%[\s\S]*50\.0%[\s\S]*75\.0%/);
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(JSON.stringify(m.snapshot()) + m.summary(), /small|large|markdown/);
  const next = new Metrics();
  next.recordCall(model, "go");
  next.acceptOffer(6, go.id);
  assert.equal(next.accepted, 0);
});

test("model comparisons bound the number of rows and retain previous entries", () => {
  const m = new Metrics();
  for (let i = 0; i < 50; i++) m.recordCall("test" + i, "go").offer(1);
  assert.equal(m.routes.length, 33);
  assert.equal(m.recordCall("test0", "go").offered, 1);
  assert.equal(m.routes.at(-1).offered, 18);
});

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
  assert.match(dashboardHtml(m, { tab: "Diagnostics" }), /10.0%/);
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
  assert.match(dashboardHtml(m, { tab: "Diagnostics" }), /Stop · marker<\/dt><dd>1/);
  assert.doesNotMatch(dashboardHtml(), /Stop · marker|59[.]0 ms/);
});

test("session export has anonymous groups, no raw identifiers, and only aggregate timing data", () => {
  const m = new Metrics();
  const r = m.recordCall("private/secret-model", "internal-language");
  r.first(30);
  r.offer(120);
  r.offer(350);
  m.generatedChars = 200;
  m.economySkipped = 4;
  m.acceptOffer(50, r.id);
  const data = m.anonymized();
  assert.equal(data.totals.acceptedChars, 50);
  assert.equal(data.totals.economySkipped, 4);
  assert.equal(data.groups[0].medianMs, 120);
  assert.deepEqual(data.groups[0].withinMs, { 150: 1, 250: 1, 500: 2 });
  assert.doesNotMatch(JSON.stringify(data), /private|secret|internal|language|samples|prompt/);
  assert.match(dashboardHtml(m), /Accepted \/ generated chars<\/dt><dd>25.0%/);
  assert.equal(m.acceptedPerMinute, undefined);
});

test("the dashboard follows the latest call for each model and language, even on a return visit", () => {
  const stats = new Metrics();
  const cards = (sort) =>
    Array.from(
      models(stats, sort).matchAll(/<bdi>([^<]+)<\/bdi><small>([^<]+)<\/small>/g),
      ([, model, language]) => model + "/" + language,
    );

  const go = stats.recordCall("small", "go");
  stats.recordCall("small", "markdown");
  const large = stats.recordCall("large", "go");
  assert.deepEqual(cards(), ["large/go", "small/markdown", "small/go"]);

  assert.equal(stats.recordCall("small", "go"), go);
  stats.recordOffer(go, 2, "cache", 4);
  stats.recordOffer(large, 80, "fresh", 8);
  stats.acceptOffer(8, large.id);
  assert.deepEqual(cards(), ["small/go", "large/go", "small/markdown"]);
  assert.deepEqual(cards("First used"), ["small/go", "small/markdown", "large/go"]);

  const { totals, groups } = stats.anonymized();
  assert.equal(totals.calls, 4);
  assert.deepEqual(
    groups.map((group) => group.calls),
    [2, 1, 1],
  );
  assert.ok(groups.every((group) => !("lastCall" in group)));
});

test("comparison order is independent of export grouping and leaves missing values last", () => {
  const m = new Metrics();
  const a = m.recordCall("zulu", "go");
  const b = m.recordCall("alpha", "go");
  m.recordCall("zero", "go");
  a.offer(95);
  a.accept(1);
  b.offer(50);
  b.offer(75);
  for (const sort of ["Model name", "Most offers", "Lowest median latency"]) {
    const html = models(m, sort);
    assert.ok(html.indexOf("alpha") < html.indexOf("zulu"), sort);
  }
  const html = models(m, "Highest acceptance");
  assert.ok(html.indexOf("zulu") < html.indexOf("alpha"));
  assert.ok(html.indexOf("alpha") < html.indexOf("zero"));
  assert.equal(m.routes[0], a);
});

test("accepted character rate uses elapsed session time after a full minute", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const stats = new Metrics();
  stats.acceptOffer(120);
  now = 59999;
  assert.equal(stats.acceptedPerMinute, undefined);
  now = 60000;
  assert.equal(stats.acceptedPerMinute, 120);
  now = 120000;
  assert.equal(stats.acceptedPerMinute, 60);
});

test("sorting the dashboard reads each median once and new samples refresh only the affected timings", (t) => {
  const metrics = new Metrics();
  const routes = Array.from({ length: 12 }, (_, index) =>
    metrics.recordCall("model-" + index, "go"),
  );
  const calls = routes.map((route) => t.mock.method(route, "percentile"));
  for (const [index, route] of routes.entries()) {
    route.offer(100 - index);
    route.first(20);
  }
  const html = models(metrics, "Lowest median latency");
  for (const spy of calls) {
    assert.equal(spy.mock.calls.filter(({ arguments: [q, kind] }) => q === 0.5 && !kind).length, 1);
  }
  assert.equal(models(metrics, "Lowest median latency"), html);
  routes[0].offer(1, "cache");
  assert.equal(routes[0].percentile(0.5), 1);
  assert.equal(routes[0].percentile(0.95), 100);
  assert.equal(routes[0].percentile(0.5, "fresh"), 100);
  assert.equal(routes[0].percentile(0.5, "cache"), 1);
  assert.equal(routes[0].percentile(0.5, "first"), 20);
  const updated = models(metrics, "Lowest median latency");
  assert.ok(updated.indexOf(">model-0<") < updated.indexOf(">model-11<"));
});

test("reuse estimates need a fresh baseline on the same route and include slower hits", () => {
  const stats = new Metrics();
  const go = stats.recordCall("private", "go");
  const md = stats.recordCall("private", "markdown");
  for (const value of [90, 120, 150]) stats.recordOffer(go, value, "fresh", 10);
  stats.recordOffer(md, 10, "cache", 10);
  assert.equal(stats.estimatedOffers, 0);
  stats.recordOffer(go, 3, "cache", 5);
  stats.recordOffer(go, 140, "stream", 6);
  assert.equal(stats.estimatedSavedMs, 97);
  assert.equal(go.estimatedOffers, 2);
  assert.equal(stats.reusedOffers, 3);
  assert.equal(md.estimatedOffers, 0);
  stats.recordPrefix(3, go.id);
  assert.equal(stats.acceptedChars, 0);
  stats.acceptOffer(9, go.id, true);
  assert.equal(go.firstGuards, 1);
  assert.equal(stats.acceptedChars, 9);
  assert.equal(stats.anonymized().groups[0].prefixChars, 3);
  assert.match(dashboardHtml(stats), /97.0 ms/);
  const reset = new Metrics();
  reset.recordPrefix(8, go.id);
  assert.equal(reset.prefixEdits, 0);
});

test("busy dashboards preserve per-route totals, privacy and overflow grouping through every sort", () => {
  const stats = new Metrics();
  for (let i = 0; i < 128; i++) {
    const route = stats.recordCall("private-" + Math.floor(i / 4), "lang-" + (i % 4));
    for (const ms of [90, 100, 110]) stats.recordOffer(route, ms, "fresh", 10);
    stats.recordOffer(route, 2, "cache", 8);
    stats.recordPrefix(2, route.id);
    stats.acceptOffer(8, route.id);
  }
  const snapshot = stats.anonymized();
  assert.equal(snapshot.groups.length, 33);
  assert.equal(snapshot.groups.at(-1).offers, 96 * 4);
  assert.equal(snapshot.groups.at(-1).estimatedOffers, 0);
  assert.equal(snapshot.totals.estimatedOffers, 32);
  assert.equal(snapshot.totals.estimatedSavedMs, 32 * 98);
  assert.equal(snapshot.totals.accepted, 128);
  assert.equal(snapshot.totals.prefixEdits, 128);
  assert.doesNotMatch(JSON.stringify(snapshot), /private-|lang-/);
  for (const mode of sortModes) {
    const html = models(stats, mode);
    assert.equal(html.match(/<section>/g).length, 33);
    assert.equal(html.match(/Other models and languages/g).length, 1);
    assert.doesNotMatch(html, /private-8<|NaN|Infinity|undefined/);
    assert.deepEqual(stats.anonymized().groups, snapshot.groups);
  }
});

test("lookup times are per attempt and independent of prompt construction and request latency", () => {
  const stats = new Metrics();
  const route = stats.recordCall("private", "java");
  for (const scope of [route, stats]) {
    scope.recordLookup(3, true);
    scope.recordLookup(40, false);
  }
  const html = dashboardHtml(stats, { tab: "Diagnostics" });
  assert.match(html, /Found related code<\/dt><dd>1 \/ 2/);
  assert.match(html, /Lookup median<\/dt><dd>3.0 ms/);
  assert.match(html, /Lookup P95<\/dt><dd>40.0 ms/);
  assert.match(models(stats), /Found related code<\/dt><dd>50.0%/);
  const report = stats.anonymized();
  assert.equal(report.groups[0].lookupP95Ms, 40);
  assert.equal(report.totals.lookupMatches, 1);
  assert.doesNotMatch(JSON.stringify(report), /private|java/);
});
