// The default check never contacts a server. Live mode accepts synthetic
// fixtures only and does not read credentials or VS Code settings.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { join } = require("node:path");
const { generate } = require("../../out/generation");
const { endpoint, models, validModelId } = require("../../out/transport");
const { trials, groups, modes } = require("./selectors.cjs");

const digest = (text) => createHash("sha256").update(text).digest("hex");

function check(rows) {
  // Only compile the checked-in grader. Candidate Go stays on stdin.
  const input = rows
    .map(({ id, left, right, sibling, answer, text }) =>
      JSON.stringify({ id, left, right, sibling, answer, text }),
    )
    .join("\n");
  const output = execFileSync("go", ["run", join(__dirname, "check.go")], {
    input,
    encoding: "utf8",
    timeout: 120000,
    env: { ...process.env, GOENV: "off", GOWORK: "off", GOPROXY: "off", GOTOOLCHAIN: "local" },
  });
  const verdicts = output.trim().split(/\r?\n/);
  assert.equal(verdicts.length, rows.length);
  return verdicts;
}

async function request(server, model, row, timeoutMs) {
  const options = { model, maxTokens: 128, temperature: 0, multiline: "auto" };
  let first = null;
  const start = performance.now();
  const text = await generate(
    server,
    options,
    row.prompt,
    AbortSignal.timeout(timeoutMs),
    row.gap,
    "go",
    () => {},
    (event) => {
      if (event === "first") first = performance.now() - start;
    },
  );
  return { ...row, ms: performance.now() - start, first, text };
}

function percentile(samples, p) {
  const sorted = samples.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.ceil(sorted.length * p) - 1] : null;
}

function summary(samples) {
  return {
    trials: samples.length,
    matches: samples.filter((s) => s.verdict === "match").length,
    firstMs: percentile(
      samples.map((s) => s.first),
      0.5,
    ),
    medianMs: percentile(
      samples.map((s) => s.ms),
      0.5,
    ),
    p95Ms: percentile(
      samples.map((s) => s.ms),
      0.95,
    ),
  };
}

async function run(args) {
  const rows = [...trials()];
  if (!args.length || (args.length === 1 && args[0] === "--check")) {
    const tests = rows.map((row) => ({ ...row, text: row.answer }));
    tests.push({ ...rows[0], text: "Code" }, { ...rows[0], text: "missing()" });
    const verdicts = check(tests);
    assert.ok(verdicts.slice(0, -2).every((v) => v === "match"));
    assert.deepEqual(verdicts.slice(-2), ["typed", "type"]);
    return { offline: true, references: rows.length, negativeControls: 2 };
  }
  const [flag, url, model] = args;
  if (flag !== "--live" || args.length !== 3 || !validModelId(model) || model !== model.trim())
    throw Error("Use --check or --live LOOPBACK_API_BASE MODEL_ID");
  const server = { base: endpoint(url) };
  // Fail before inference if the local Go toolchain is missing or unusable.
  check([{ ...rows[0], text: rows[0].answer }]);
  if (!(await models(server, AbortSignal.timeout(5000))).includes(model))
    throw Error("Unknown model");
  await request(server, model, rows[0], 120000);
  const responses = [];
  for (const row of rows) responses.push(await request(server, model, row, 3000));
  const grades = check(responses);
  const samples = responses.map(({ id, group, mode, prompt, text, first, ms }, i) => ({
    id,
    group,
    mode,
    first,
    ms,
    bytes: Buffer.byteLength(prompt),
    promptHash: digest(prompt),
    editHash: digest(text),
    verdict: grades[i],
  }));
  const panel = samples.filter((s) => groups.includes(s.group));
  const totals = Object.fromEntries(
    modes.map((mode) => [mode, summary(panel.filter((s) => s.mode === mode))]),
  );
  const controls = {};
  for (const sample of samples) {
    if (groups.includes(sample.group)) continue;
    const key = sample.group + "/" + sample.mode;
    (controls[key] ??= []).push(sample);
  }
  return {
    totals,
    controls: Object.fromEntries(Object.entries(controls).map(([key, set]) => [key, summary(set)])),
    samples,
  };
}

if (require.main === module) {
  run(process.argv.slice(2))
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
module.exports = { run, summary };
