// Consume an optional offline capture. The no-argument path checks controls.
// Don't compile or run model outputs, even when they match the fixture.
const assert = require("node:assert/strict");
const apps = require("./cases.cjs");
const { quietGoEnd, invalidGoOffer } = require("../../out/goPolicy");
const { unfinishedCopy } = require("../../out/adjacent");
const { completionStream } = require("../../out/completion");
const { planRequest } = require("../../out/request");
const settings = {
  code: true,
  template: "qwen",
  apiMode: "fim",
  model: "fixture",
  languageModels: {},
  maxTokens: 128,
};
function replay(rows) {
  const saved = rows && new Map(rows.map((r) => [r.id, r]));
  const outcomes = [];
  for (const { steps, goal, source } of apps) {
    const plan = planRequest(settings, "go", undefined, undefined, undefined, goal);
    for (const step of steps) {
      if (saved) assert(saved.has(step.id), "Missing " + step.id);
      const { id, left, right, expected } = step;
      assert(source.startsWith(left + expected));
      const gap = { left, right };
      const prompt = plan.prompt(gap, [], "main.go");
      assert(prompt.includes(goal));
      const quiet = quietGoEnd(gap);
      const chunks = saved ? saved.get(id).chunks : [expected || "func main() {"];
      const stream = completionStream(gap, "auto", "go");
      if (!quiet)
        for (const chunk of chunks) {
          if (stream(chunk).stop) break;
        }
      const text = quiet ? "" : stream.finish().text;
      const filtered = text && (invalidGoOffer(gap, text) || unfinishedCopy(gap, text));
      const shown = filtered ? "" : text;
      if (!saved) assert.equal(shown, expected, id);
      outcomes.push({ id, quiet, shown, exact: expected === shown });
    }
  }
  if (saved) assert.equal(rows.length, outcomes.length);
  return outcomes;
}
module.exports = { replay };
if (require.main === module) {
  const path = process.argv[2];
  const rows = path
    ? require("node:fs")
        .readFileSync(path, "utf8")
        .trim()
        .split(/\r?\n/)
        .map((line) => JSON.parse(line))
    : undefined;
  const results = replay(rows);
  if (rows) for (const r of results) console.log(JSON.stringify(r));
  else
    console.log(
      results.length +
        " controls passed, including " +
        results.filter((r) => r.quiet).length +
        " quiet ends.",
    );
}
