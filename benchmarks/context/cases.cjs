// Only the selected IDs are stored here. Public Go sources come from the pinned
// dataset via ../heldout/reconstruct.py. Targets are kept separate from context.
const assert = require("node:assert/strict");
const selection = require("./selection.json");

function corpus(go) {
  const rows = new Map(go.map((r) => ["g" + r.id, { ...r, id: "g" + r.id, lang: "go" }]));
  for (const r of [
    ...require("../markdown/cases.json"),
    ...require("../markdown/passages.json"),
    ...require("../markdown/holdout.json"),
  ]) {
    const [left, right] = r.source.split("<gap>");
    rows.set(r.id, { id: r.id, left, right, answer: r.answer, file: "draft.md", lang: "markdown" });
  }
  const selected = selection.map((id) => rows.get(id));
  assert.equal(new Set(selected.map((r) => r?.id)).size, 140);
  assert(
    selected.every(
      (r) =>
        r &&
        !r.file.includes("/") &&
        !r.file.includes("\\") &&
        !r.left.includes("<|") &&
        !r.right.includes("<|"),
    ),
  );
  return selected;
}

// Both variants have identical local text. Only the distant name changes.
function distant() {
  const pairs = [
    ["backup", "Cedar", "Birch"],
    ["reports", "Orchid", "Tulip"],
    ["storage", "Ivory", "Onyx"],
    ["imports", "Kite", "Swift"],
    ["build", "Lake", "Hill"],
    ["delivery", "Pear", "Plum"],
    ["search", "Sand", "Slate"],
    ["export", "Mercury", "Venus"],
    ["billing", "Silver", "Gold"],
    ["index", "Green", "Blue"],
    ["events", "Maple", "Pine"],
    ["audit", "Oak", "Ash"],
  ];
  const steps = [
    "Confirm access to the staging environment",
    "Check that the test account is enabled",
    "Record the current version in the ticket",
    "Review the rollback procedure with the team",
    "Start a dry run using sample records",
    "Compare the totals with the previous run",
    "Confirm that logs exclude personal data",
    "Review the change with the support team",
  ];
  const goBody = Array.from(
    { length: 64 },
    (_, n) => `// limit${n} returns the default retry count for stage ${n}.
func limit${n}() int {
    return ${(n % 7) + 1}
}

`,
  ).join("");
  const mdBody = Array.from(
    { length: 24 },
    (_, n) =>
      `## Stage ${n + 1}\n\n${steps[n % 8]}. ${steps[(n + 3) % 8]}. Keep a copy of the checklist with the change request. If a check fails, pause here until the cause is understood.\n\n`,
  ).join("");
  const rows = [];
  for (const [i, [noun, a, b]] of pairs.entries()) {
    const title = noun[0].toUpperCase() + noun.slice(1);
    for (const [j, answer] of [a, b].entries()) {
      const go = `package queue\n\n// The ${noun} queue uses the ${answer} backend.\nfunc open${answer}() string { return "${answer.toLowerCase()}" }`;
      const md = `# ${title} migration to ${answer}\n\nThe team selected ${answer} as the new ${noun} platform. This guide describes the migration.`;
      rows.push({
        id: "go" + i + "-" + j,
        other: "go" + i + "-" + (1 - j),
        lang: "go",
        file: "queue.go",
        intro: go,
        left: go + "\n\n" + goBody + `func connect${title}() string {\n\treturn open`,
        right: "()\n}\n",
        answer,
      });
      rows.push({
        id: "markdown" + i + "-" + j,
        other: "markdown" + i + "-" + (1 - j),
        lang: "markdown",
        file: "guide.md",
        intro: md,
        left: md + "\n\n" + mdBody + `## Summary\n\nThe new ${noun} platform is called `,
        right: ".\n\n## Sign-off\n\nNotify the project owner.",
        answer,
      });
    }
  }
  return rows;
}
// Hold out one file from each remaining repository. Pin the documentation
// revision so future edits cannot move the Markdown gaps.
function replication(go) {
  const { execFileSync } = require("node:child_process");
  const { order, spans } = require("./replication.json");
  const files = new Map();
  const code = new Map(go.map((r) => ["g" + r.id, r]));
  return order.map((id) => {
    if (code.has(id)) return { ...code.get(id), id, lang: "go" };
    const [path, start, length] = spans[id];
    if (!files.has(path)) {
      const source = execFileSync(
        "git",
        ["show", "c479eb22d332650d37c64be1318e65a3140f520f:" + path],
        { cwd: __dirname, encoding: "utf8" },
      );
      files.set(path, Array.from(source));
    }
    const chars = files.get(path);
    const left = chars.slice(0, start).join("").replaceAll("<|", "< |");
    const right = chars
      .slice(start + length)
      .join("")
      .replaceAll("<|", "< |");
    const answer = chars.slice(start, start + length).join("");
    assert(answer.trim());
    return { id, file: path.split("/").pop(), lang: "markdown", left, right, answer };
  });
}
function transfer() {
  const go = new Map(
    require("./intent.json")
      .filter((r) => r.lang === "go")
      .map((r) => [r.id, r]),
  );
  return require("./transfer.json").map((r) =>
    r.test ? { ...go.get(r.id), ...r } : { ...r, file: "draft.md", lang: "markdown" },
  );
}
module.exports = { corpus, distant, replication, transfer };
