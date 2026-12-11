// Only the benchmark invokes Go. The helper receives no filenames or answers.
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { promptFor, windowFor } = require("../../out/fim");
const { replication } = require("./cases.cjs");

function headings(left, visible) {
  const stack = [];
  let fence;
  for (const match of left.matchAll(/^.*$/gm)) {
    const line = match[0];
    if (fence) {
      if (line.trim().length >= fence.length && [...line.trim()].every((c) => c === fence[0]))
        fence = undefined;
      continue;
    }
    const start = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (start) {
      fence = start[1];
      continue;
    }
    const h = /^ {0,3}(#{1,6})[ \t]+\S/.exec(line);
    if (!h) continue;
    const level = h[1].length;
    stack.length = level;
    stack[level - 1] = { line: line.trim(), end: match.index + line.length };
  }
  return stack.filter((h) => h.end <= left.length - visible.length).map((h) => h.line);
}
function scopeCases(go, followUp = false) {
  const inputs = go.map((r) => {
    const gap = windowFor(r, "responsive");
    return {
      Left: r.left,
      Right: r.right,
      Prefix: Buffer.byteLength(gap.left),
      Suffix: Buffer.byteLength(gap.right),
    };
  });
  const parsed = JSON.parse(
    execFileSync("go", ["run", "scope.go"], {
      cwd: __dirname,
      input: JSON.stringify(inputs),
      maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, GOPROXY: "off", GOWORK: "off" },
    }),
  );
  const pool = go.map((r, i) => ({ ...r, id: "g" + r.id, lang: "go", facts: parsed[i] }));
  for (const r of replication(go).filter((r) => r.lang === "markdown")) {
    pool.push({ ...r, facts: { Headings: headings(r.left, windowFor(r, "responsive").left) } });
  }
  const hash = (r) =>
    createHash("sha256")
      .update("scope-v1/" + r.id)
      .digest("hex");
  pool.sort((a, b) => hash(a).localeCompare(hash(b)));
  const chosen = [],
    used = new Set();
  const groups = ["Signature", "Types", "Receiver", "Headings"];
  if (followUp) groups.push("FollowUp");
  for (const group of groups) {
    const extra = group === "FollowUp";
    const kind = extra ? "Receiver" : group;
    const repos = new Set();
    for (const r of pool) {
      if (used.has(r.id) || !r.facts[kind]?.length || (!extra && r.repo && repos.has(r.repo)))
        continue;
      const lines = [];
      for (const text of r.facts[kind]) {
        if ([...lines, text].join("\n").length <= 768) lines.push(text);
      }
      if (!lines.length) continue;
      chosen.push({ ...r, group, context: lines.join("\n") });
      used.add(r.id);
      if (r.repo) repos.add(r.repo);
      if (!extra && chosen.filter((row) => row.group === group).length === 12) break;
    }
  }
  return chosen.filter((r) => (r.group === "FollowUp") === followUp);
}
function scopePrompt(r, arm) {
  const gap = windowFor(r, "responsive");
  const base = promptFor(gap, "qwen", [], r.file);
  if (arm === "base" || !r.context) return { gap, prompt: base };
  const go = r.lang === "go";
  const note = go
    ? r.context.replace(/^/gm, "// ")
    : "<!-- " + r.context.replaceAll("-->", "-- >") + " -->";
  const prefix = arm === "note" ? note : r.context;
  const prompt =
    arm === "source" && go
      ? promptFor(gap, "qwen", [{ name: "scope.go", text: r.context }], r.file)
      : base.replace("<|fim_prefix|>", () => "<|fim_prefix|>" + prefix + "\n");
  return { gap, prompt };
}
module.exports = { headings, scopeCases, scopePrompt };
