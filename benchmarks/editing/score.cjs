// Score only deliberate decisions. Never infer human acceptance from a match.
const apps = require("./cases.cjs");
const assert = require("node:assert/strict");

function score(rows) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const totals = {
    steps: 0,
    offers: 0,
    requests: 0,
    unhelpfulRequests: 0,
    accepted: 0,
    retained: 0,
    revised: 0,
    dismissed: 0,
    partials: 0,
    correctSilence: 0,
    unwantedAtEnd: 0,
    missed: 0,
    invalid: 0,
    unsupported: 0,
    typed: 0,
  };
  const times = [];
  for (const app of apps) {
    totals.typed += app.source.length;
    for (const step of app.steps) {
      const r = byId.get(step.id);
      assert.ok(r, "Missing " + step.id);
      const { text, accepted, retained } = r;
      assert.equal(typeof text, "string");
      assert.ok(
        Number.isSafeInteger(accepted) &&
          Number.isSafeInteger(retained) &&
          retained >= 0 &&
          accepted >= retained &&
          accepted <= text.length,
        step.id,
      );
      assert.equal(typeof r.requested, "boolean");
      assert.ok(!r.error, "Resolve transport errors before grading");
      totals.steps++;
      totals.offers += Number(!!text);
      totals.requests += Number(r.requested);
      totals.unhelpfulRequests += Number(r.requested && !retained);
      totals.accepted += accepted;
      totals.retained += retained;
      totals.revised += accepted - retained;
      totals.dismissed += text.length - accepted;
      totals.typed -= retained;
      totals.partials += Number(accepted > 0 && accepted < text.length);
      if (!step.expected) {
        if (text) totals.unwantedAtEnd++;
        else totals.correctSilence++;
      } else if (!text) totals.missed++;
      if (text) {
        assert.equal(typeof r.invalid, "boolean", step.id);
        assert.equal(typeof r.unsupported, "boolean", step.id);
        totals.invalid += Number(r.invalid);
        totals.unsupported += Number(r.unsupported);
      }
      if (retained && Number.isFinite(r.ms) && r.ms >= 0) times.push(r.ms);
    }
  }
  assert.equal(totals.steps, rows.length);
  assert.ok(totals.typed > 0);
  times.sort((a, b) => a - b);
  return {
    ...totals,
    offersPer100Typed: (totals.offers * 100) / totals.typed,
    ...(times.length
      ? {
          timedUseful: times.length,
          medianUsableMs: times[Math.ceil(0.5 * times.length) - 1],
          p95UsableMs: times[Math.ceil(0.95 * times.length) - 1],
        }
      : {}),
  };
}
module.exports = { score };
if (require.main === module) {
  const rows = require("node:fs")
    .readFileSync(process.argv[2], "utf8")
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));
  console.log(JSON.stringify(score(rows), null, 2));
}
