// Receives cases from reconstruct.py. Results omit prompts, source files and generated code.
const fs = require("node:fs");
const { execFile } = require("node:child_process");
const { endpoint, models } = require("../../out/transport");
const { generate } = require("../../out/generation");
const { windowFor, promptFor } = require("../../out/fim");
const round = (n) => Math.round(n * 10) / 10;
function format(text) {
  return new Promise((resolve, reject) => {
    const child = execFile("gofmt", [], { encoding: "utf8", timeout: 10000 }, (error, stdout) => {
      if (!error) resolve(stdout);
      else if (error.code === 2) resolve(null);
      else reject(error);
    });
    child.stdin.on("error", (error) => {
      if (error.code !== "EPIPE") reject(error);
    });
    child.stdin.end(text);
  });
}
function summarize(rows) {
  function quantile(key, p) {
    const values = rows
      .map((r) => r[key])
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    return values.length ? round(values[Math.ceil(values.length * p) - 1]) : null;
  }
  const count = (k) => rows.filter((r) => r[k]).length;
  return {
    n: rows.length,
    offered: count("offered"),
    exact: count("exact"),
    formatted: count("formatted"),
    parse: count("parse"),
    error: count("error"),
    ms50: quantile("ms", 0.5),
    ms95: quantile("ms", 0.95),
    first50: quantile("first", 0.5),
    first95: quantile("first", 0.95),
  };
}
// Use the same long-file gaps for all three server-cache working sets.
async function followUps(rows, trial) {
  const cases = [3, 5, 6, 7, 15, 23, 31, 32, 35, 38, 44, 51].map((i) => rows[i]);
  const samples = [];
  for (const width of [1, 4, 12]) {
    for (let pass = 0; pass < cases.length / width; pass++) {
      // One file changes on every pass. Four files repeat three times.
      const group = width === 1 ? [cases[pass]] : cases.slice(0, width);
      for (let typed = 0; typed <= 3; typed++) {
        for (const row of group) {
          const left = row.left + row.answer.slice(0, typed);
          const { first, ms, text, error } = await trial({ ...row, left }, 1500);
          samples.push({
            id: row.id,
            width,
            pass,
            typed,
            first,
            ms,
            exact: text === row.answer.slice(typed),
            error,
          });
        }
      }
    }
  }
  return samples;
}

async function main() {
  const rows = JSON.parse(fs.readFileSync(0, "utf8"));
  const flags = process.argv.slice(4);
  if (
    rows.length !== 512 ||
    !process.argv[3] ||
    flags.some((f) => !["--adaptive", "--follow-ups", "--starcoder"].includes(f))
  )
    throw Error(
      "Expected 512 cases, a loopback API base, a model ID and optional --adaptive, --follow-ups or --starcoder",
    );
  const server = { base: endpoint(process.argv[2]), key: process.env.OPENINLINE_BENCH_KEY };
  const template = flags.includes("--starcoder") ? "starcoder" : "qwen";
  const opts = {
    model: process.argv[3],
    temperature: 0.1,
    maxTokens: 128,
    multiline: flags.includes("--adaptive") ? "adaptive" : "auto",
  };
  if (!(await models(server, AbortSignal.timeout(5000))).includes(opts.model))
    throw Error("Model is not listed");
  async function trial(row, timeout) {
    const gap = windowFor(row, "responsive"),
      prompt = promptFor(gap, template, [], row.file);
    const result = { id: row.id, kind: row.kind, first: null, text: "" };
    const signal = AbortSignal.timeout(timeout),
      start = performance.now();
    try {
      result.text = await generate(
        server,
        opts,
        prompt,
        signal,
        gap,
        "go",
        () => {},
        (event) => {
          if (event === "first") result.first = performance.now() - start;
          else if (event !== "chunk") result.stop = event;
        },
      );
    } catch (error) {
      result.error = signal.aborted ? "timeout" : error.name;
    }
    result.ms = performance.now() - start;
    return result;
  }
  const warm = await trial(
    { left: "package p\nfunc sum(a,b int) int {\n\treturn a +", right: "\n}\n", file: "warm.go" },
    30000,
  );
  if (warm.error || !warm.text.trim()) throw Error("Warm-up failed");
  const samples = [];
  for (const row of rows) samples.push(await trial(row, 1500));
  const followUpSamples = flags.includes("--follow-ups") ? await followUps(rows, trial) : undefined;
  // Grade after inference so gofmt never runs between timed requests.
  for (const [i, r] of samples.entries()) {
    const { left, right, answer } = rows[i];
    const ref = await format(left + answer + right);
    if (!ref) throw Error("Invalid reference at " + i);
    r.offered = !!r.text.trim();
    const actual = r.offered ? await format(left + r.text + right) : null;
    r.exact = r.offered && r.text === answer;
    r.formatted = actual === ref;
    r.parse = !!actual;
    delete r.text;
  }
  const byKind = {};
  for (const kind of new Set(rows.map((r) => r.kind)))
    byKind[kind] = summarize(samples.filter((r) => r.kind === kind));
  const summary = summarize(samples);
  console.log(
    JSON.stringify(
      {
        model: opts.model,
        template,
        multiline: opts.multiline,
        summary,
        byKind,
        samples,
        followUpSamples,
      },
      null,
      2,
    ),
  );
  if (summary.error || followUpSamples?.some((r) => r.error)) process.exitCode = 1;
}
main().catch((e) => {
  console.error(e.name, e.status || "Check the input, gofmt, model ID and local server.");
  process.exitCode = 1;
});
