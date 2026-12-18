const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const attempts = require("../benchmarks/hosted/first-attempts.json");
const transport = require("../benchmarks/hosted/transport.json");
const release = require("../benchmarks/hosted/release-0.13.json");
const { SessionPrice } = require("../out/pricing");

const page = readFileSync("docs/performance/hosted.md", "utf8");
const count = (value) => value.toLocaleString("en-US");
function checkRow(cells) {
  const line = "| " + cells.join(" | ") + " |";
  assert.ok(page.includes(line), "Missing benchmark row " + line);
}

function checkResults(results, matchedCount, checkTables) {
  for (const [name, { model, tier, go, functional, markdown, matched }] of Object.entries(
    results,
  )) {
    if (!matched) continue;
    const price = new SessionPrice();
    const claude = model.startsWith("claude-");
    const record = price.start(model, true, {
      apiMode: claude ? "anthropic" : "responses",
      serviceTier: tier,
    });
    const { input, cached, shortWrites, longWrites, output } = matched;
    assert.equal(matched.requests, matchedCount);
    record(
      claude
        ? {
            input_tokens: input,
            output_tokens: output,
            cache_read_input_tokens: cached,
            cache_creation_input_tokens: shortWrites + longWrites,
            cache_creation: {
              ephemeral_5m_input_tokens: shortWrites,
              ephemeral_1h_input_tokens: longWrites,
            },
          }
        : {
            input_tokens: input + cached + shortWrites + longWrites,
            output_tokens: output,
            input_tokens_details: {
              cached_tokens: cached,
              cache_write_tokens: shortWrites + longWrites,
              cache_write_tokens_details: {
                ttl_30m_tokens: shortWrites,
                ttl_12h_tokens: longWrites,
              },
            },
          },
    );
    assert.ok(Math.abs(price.usd - matched.usd) < 1e-8, name);
    if (name.endsWith(" control")) continue;
    checkTables(name, { go, functional, markdown, matched });
  }
}

function checkEarlierTables(name, { go, functional, markdown, matched }) {
  checkRow([
    name,
    ...[go, functional, markdown].map((x) => x.passed + " · " + count(x.median)),
    "$" + matched.usd.toFixed(3),
  ]);
  checkRow([name, go.by500, markdown.by500, count(go.p95), count(markdown.p95)]);
}

function checkHostedTables(name, { go, functional, markdown, matched }) {
  for (const { n, passed, by500, median, p95 } of [go, functional, markdown]) {
    checkRow([
      name,
      `<meter aria-hidden="true" max="${n}" value="${passed}"></meter> ${passed}`,
      by500,
      count(median) + " ms",
      count(p95) + " ms",
    ]);
  }

  const costs = ["go", "functional", "markdown"].map((key) => matched.byPanel[key]);
  assert.deepEqual(
    costs.map((cost) => cost.requests),
    [95, 145, 74],
  );
  const total = costs.reduce((sum, cost) => sum + cost.usd, 0);
  assert.ok(Math.abs(total - matched.usd) < 1e-8, name);
  checkRow([name, ...[matched, ...costs].map((cost) => "$" + cost.usd.toFixed(3))]);
}

test("hosted results use first attempts and matched receipts at benchmark prices", (t) => {
  // Sol's Ultrafast promotion is time-limited.
  t.mock.method(Date, "now", () => Date.UTC(2026, 11, 18));
  checkResults(attempts, 769, checkEarlierTables);
  checkResults(release.results, 314, checkHostedTables);
});

function checkTransport(name, http, ws) {
  const cells = [name];
  for (const panel of ["go", "markdown"]) {
    for (const field of ["median", "by500"]) {
      cells.push(http[panel][field] + " → " + ws[panel][field]);
    }
  }
  checkRow(cells);
}

test("WebSocket comparisons use fresh paired HTTP controls", () => {
  for (const [name, { http, ws }] of Object.entries(transport)) {
    checkTransport(name, http, ws);
  }
  for (const name of ["Luna Fast", "Terra Fast", "Sol 6.2 Fast"]) {
    const ws = release.results[name + " WS"];
    for (const panel of [ws.go, ws.functional, ws.markdown]) {
      assert.equal(panel.webSockets, panel.n);
    }
    checkTransport(name, release.results[name], ws);
  }
});

test("Claude Markdown comparisons account for both gains and losses", () => {
  for (const name of ["Haiku 5.5", "Sonnet 5.5"]) {
    const baseline = release.results[name].markdown;
    const longer = release.results[name + " 32"].markdown;
    const { gained, lost } = release.pairs[name + " 32"].markdown;
    assert.equal(longer.n, baseline.n);
    assert.equal(longer.passed, baseline.passed + gained - lost);
    checkRow([
      name,
      baseline.passed + " → " + longer.passed,
      baseline.median + " → " + longer.median,
      gained,
      lost,
    ]);
  }
});
