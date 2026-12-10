// Only these synthetic examples are sent. Never read editor settings or project files.
const { execFileSync } = require("node:child_process");
const { models, endpoint } = require("../out/transport");
const { generate } = require("../out/generation");
const { promptFor, windowFor } = require("../out/fim");
const cases = [
  ["Sum(a,b int) int", "return a +", " b"],
  ["Square(n int) int", "return n *", " n"],
  ["IsEven(n int) bool", "return n % 2 ==", " 0"],
  ["Last(xs []int) int", "return xs[len(xs)", "-1]"],
  ["First(xs []string) string", "return xs[", "0]"],
  ["Double(n int) int", "return n *", " 2"],
  ["Empty(xs []int) bool", "return len(xs)", " == 0"],
  ["Join(a,b string) string", "return a +", " b"],
  ["Negate(b bool) bool", "return !", "b"],
  ["Count(s string) int", "return len(", "s)"],
  ["AppendOne(xs []int, v int) []int", "return append(xs,", " v)"],
  ["Inc(n int) int", "return n +", " 1"],
];
const format = (input) => {
  try {
    return execFileSync("gofmt", [], {
      input,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
};
async function run() {
  const server = { base: endpoint(process.argv[2]), key: process.env.OPENINLINE_BENCH_KEY };
  const model = process.argv[3],
    rounds = Number(process.argv[4] || 3);
  if (!model || !Number.isInteger(rounds) || rounds < 1 || rounds > 100)
    throw Error("Expected model and rounds (1–100)");
  if (!format("package bench\n")) throw Error("Install gofmt first");
  const listed = (await models(server, AbortSignal.timeout(10000))).includes(model);
  const samples = [];
  async function probe([fn, line, want]) {
    const gap = windowFor(
      { left: "package bench\n\nfunc " + fn + " {\n\t" + line, right: "\n}\n" },
      "responsive",
    );
    const expected = format(gap.left + want + gap.right);
    if (!expected) throw Error("Broken reference");
    const prompt = promptFor(gap, "qwen", [], "bench.go");
    const start = performance.now();
    let first = null;
    const elapsed = () => Math.round((performance.now() - start) * 10) / 10;
    try {
      const result = await generate(
        server,
        { model, maxTokens: 128, temperature: 0.1, multiline: "auto" },
        prompt,
        AbortSignal.timeout(30000),
        gap,
        "go",
        () => {},
        (event) => {
          if (event === "first") first = elapsed();
        },
      );
      const ms = elapsed();
      const actual = format(gap.left + result + gap.right);
      return {
        ms,
        first,
        offered: !!result,
        match: actual === expected,
        exact: result === want,
        formatted: !!actual,
      };
    } catch (e) {
      return { error: e.status || e.name, ms: elapsed() };
    }
  }
  const warm = await probe(cases[0]);
  for (let r = 0; r < rounds; r++) for (const c of cases) samples.push(await probe(c));
  const successful = samples.filter((s) => !s.error);
  const q = (field, p) => {
    const a = successful
      .map((s) => s[field])
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    return a[Math.ceil(a.length * p) - 1] ?? null;
  };
  const count = (key) => samples.filter((s) => s[key]).length;
  const summary = {
    model,
    listed,
    rounds,
    cases: cases.length,
    attempts: samples.length,
    errors: count("error"),
    offers: count("offered"),
    matches: count("match"),
    exact: count("exact"),
    formatted: count("formatted"),
    over1500: samples.filter((s) => s.ms > 1500).length,
    firstP50: q("first", 0.5),
    p50: q("ms", 0.5),
    p95: q("ms", 0.95),
  };
  console.log(JSON.stringify({ summary, warm, samples }, null, 2));
  if (summary.errors) process.exitCode = 1;
}
run().catch((e) => {
  console.error(e.name, e.status || "Check loopback URL, model, server and gofmt.");
  process.exitCode = 1;
});
