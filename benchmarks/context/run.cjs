// Local paired replay. Never print source text, completions or generated summaries.
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { execFile } = require("node:child_process");
const { setTimeout: wait } = require("node:timers/promises");
const { endpoint, complete, warmUp } = require("../../out/transport");
const { generate } = require("../../out/generation");
const { corpus, distant, replication, transfer } = require("./cases.cjs");
const { build, short, outline, extraPrompt, summaryPrompt } = require("./prompts.cjs");
const { metadataCases, metadataPrompt } = require("./metadata.cjs");
const { scopeCases, scopePrompt } = require("./scope.cjs");
const { guidedCases, guidedPrompt, stressCases } = require("./guided.cjs");
const issueField = require("./issue-field.cjs");
const profiles = require("./profiles.cjs");
const suites = {
  profiles: profiles.arms,
  profilesBoundary: profiles.arms,
  issueField: issueField.arms,
  automatic: ["base", "rule", "example", "style"],
  stress: ["hint", "unrelated", "opposite"],
  guided: ["base", "hint", "rule", "both", "example", "style", "illustrated", "all"],
  receiver: ["base", "note"],
  scope: ["base", "note", "source"],
  marker: ["path"],
  metadata: ["base", "filename", "path", "plain", "comment", "package"],
  transfer: ["base", "comment", "evidence", "assisted"],
  replication: ["base", "filename", "empty", "outline", "summary", "combo"],
  corpus: [
    "base",
    "plain",
    "comment",
    "project",
    "outline",
    "summary",
    "combo",
    "guided",
    "example",
    "virtual",
  ],
  intent: ["base", "plain", "comment", "virtual", "project", "example", "both", "near"],
  distant: ["base", "summary", "outline", "combo", "stale", "intro", "staleOutline"],
  extended: ["inline", "top", "related", "hybrid", "long", "repeat"],
  timing: ["none", "blocking", "abort", "switch", "cached"],
};
const [url, model, suite] = process.argv.slice(2);
const emit = (row) => console.log(JSON.stringify(row));
const digest = (id, text) =>
  createHash("sha256")
    .update(id + "\0" + text)
    .digest("hex")
    .slice(0, 8);
function formatted(text) {
  return new Promise((resolve, reject) => {
    const child = execFile("gofmt", [], { encoding: "utf8", timeout: 10000 }, (error, stdout) => {
      if (!error) resolve(stdout);
      else if (error.code === 2) resolve(null);
      else reject(error);
    });
    child.stdin.on("error", reject);
    child.stdin.end(text);
  });
}
async function matches(r, text, reference) {
  if (!text.trim()) return false;
  if (r.lang === "go") {
    return reference === (await formatted(r.left + text + r.right));
  }
  const clean = (s) => s.replace(/\s+/g, " ").trim();
  return clean(text) === clean(r.answer);
}
async function summarize(server, r, signal = AbortSignal.timeout(15000)) {
  const start = performance.now();
  let raw = "";
  for await (const token of complete(server, model, summaryPrompt(r), signal, {
    maxTokens: 48,
    temperature: 0,
  })) {
    raw += token;
    if (raw.trimStart().includes("\n") || /[.!?](?:\s|$)/.test(raw)) break;
  }
  const summary = short(
    (r.lang === "go" ? "This Go file " : "This document ") + raw.trim().split("\n")[0],
  );
  return { summary, ms: performance.now() - start };
}
async function run() {
  const variants = suites[suite];
  const scoped = suite === "scope" || suite === "receiver";
  const fileLabels = suite === "metadata" || suite === "marker";
  if (!url || !model || !Object.hasOwn(suites, suite))
    throw Error("Expected loopback URL, model ID and suite: " + Object.keys(suites).join(", "));
  const server = { base: endpoint(url) };
  let rows;
  if (suite === "profilesBoundary") rows = profiles.boundaries();
  else if (suite === "issueField") rows = issueField.cases();
  else if (suite === "stress") rows = stressCases();
  else if (suite === "guided") rows = guidedCases();
  else if (suite === "intent") rows = require("./intent.json");
  else if (suite === "transfer") rows = transfer();
  else if (suite === "distant") rows = distant();
  else {
    const go = JSON.parse(fs.readFileSync(0, "utf8"));
    if (suite === "profiles") rows = profiles.cases(go);
    else if (suite === "automatic") {
      rows = [
        ...guidedCases().map((r) => ({ ...r, group: "relevant" })),
        ...corpus(go).map((r) => ({
          ...r,
          group: "ordinary",
          convention:
            r.lang === "go" ? "Store timestamps in UTC." : "Use OPS-prefixed issue references.",
          example: r.lang === "markdown" ? "Issue: OPS-179" : undefined,
        })),
      ];
    } else if (scoped) rows = scopeCases(go, suite === "receiver");
    else if (fileLabels) rows = metadataCases(go);
    else rows = suite === "replication" ? replication(go) : corpus(go);
    if (suite === "extended") rows.push(...distant());
  }
  const index = new Map(rows.map((r) => [r.id, r]));
  const summaries = new Map();
  await warmUp(server, model, AbortSignal.timeout(30000));
  if (["corpus", "replication", "extended", "distant", "timing"].includes(suite)) {
    for (const r of rows) {
      const { summary, ms } = await summarize(server, r);
      summaries.set(r.id, summary);
      emit({
        id: r.id,
        arm: "generate-summary",
        ms,
        chars: summary.length,
        digest: digest(r.id, summary),
      });
    }
  }
  let tests = rows;
  if (suite === "timing") {
    const length = (r) => r.left.length + r.right.length;
    const ordered = rows.filter((r) => r.lang === "go").sort((a, b) => length(a) - length(b));
    tests = Array.from({ length: 24 }, (_, i) => ordered[(i % 3) * 30 + 9 + Math.floor(i / 3)]);
    for (const r of tests)
      r.previous = [1, 2].map((k) => ordered[(ordered.indexOf(r) + k) % ordered.length]);
  }
  for (const [i, r] of tests.entries()) {
    if (suite === "marker" && r.split === "sample") continue;
    let arms = variants;
    if (suite === "automatic" && r.lang === "go") arms = ["base", "rule"];
    if (suite === "guided" && r.lang === "go") arms = variants.slice(0, 4);
    if (suite === "metadata" && r.split !== "sample") arms = ["base", "comment", "plain"];
    // Spot-check the baseline on a deterministic subset during the follow-up.
    if (suite === "marker" && i % 17 === 0) arms = ["base", "path"];
    const reference = r.lang === "go" ? await formatted(r.left + r.answer + r.right) : null;
    if (r.lang === "go" && !reference) throw Error("Invalid Go reference " + r.id);
    // Rotate the first variant and alternate direction for the paired trials.
    const reverse = (suite === "corpus" || suite === "intent") && i % 2 === 0;
    for (let j = 0; j < arms.length; j++) {
      const arm = arms[(i + (reverse ? -j : j) + arms.length) % arms.length];
      const pending = [];
      if (suite === "timing" && ["blocking", "abort", "switch"].includes(arm)) {
        for (const source of arm === "switch" ? [...r.previous, r] : [r]) {
          const controller = new AbortController();
          pending.push(
            summarize(
              server,
              source,
              AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
            ).then(
              () => "finished",
              (e) => (controller.signal.aborted ? "aborted" : e.name),
            ),
          );
          await wait(50);
          if (arm !== "blocking") controller.abort();
        }
      }
      const start = performance.now();
      const summary = summaries.get(arm === "stale" ? r.other : r.id);
      const opts =
        arm === "intro"
          ? { outline: r.intro }
          : arm === "staleOutline"
            ? { outline: outline(index.get(r.other)) }
            : suite === "intent" || suite === "transfer"
              ? r
              : {};
      const variant =
        { intro: "outline", staleOutline: "outline", stale: "summary", cached: "summary" }[arm] ??
        arm;
      let request;
      if (suite === "profiles" || suite === "profilesBoundary") request = profiles.request(r, arm);
      else if (suite === "issueField") request = issueField.request(r, arm);
      else if (["automatic", "guided", "stress"].includes(suite)) request = guidedPrompt(r, arm);
      else if (scoped) request = scopePrompt(r, arm);
      else if (fileLabels) request = metadataPrompt(r, arm);
      else if (suite === "extended") request = extraPrompt(r, arm, summary);
      else request = build(r, variant, summary, opts);
      const { prompt, gap } = request;
      const signal = AbortSignal.timeout(3000);
      let text = "",
        first = null,
        error;
      try {
        text = await generate(
          server,
          { model, maxTokens: r.lang === "go" ? 128 : 24, temperature: 0, multiline: "auto" },
          prompt,
          signal,
          gap,
          r.lang,
          () => {},
          (ev) => {
            if (ev === "first") first = performance.now() - start;
          },
        );
      } catch (e) {
        if (!signal.aborted) throw e;
        error = "timeout";
      }
      const ms = performance.now() - start;
      const background = await Promise.all(pending);
      emit({
        id: r.id,
        arm,
        lang: r.lang,
        group: r.group,
        project: r.project,
        ...(suite === "issueField" && issueField.flags(text)),
        ms,
        first,
        error,
        background,
        offered: !!text.trim(),
        match: await matches(r, text, reference),
        digest: digest(r.id, text),
      });
      if (suite === "timing") await wait(45);
    }
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
