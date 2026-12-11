const { guidedPrompt } = require("./guided.cjs");

const arms = ["base", "rule", "format", "concrete"];
const labelAtCursor = /^(?:[ \t]*)(?:[-*] )?(?:Issue:|\*\*Issue:\*\*)[ \t]*$/i;

function cases() {
  const rows = [];
  for (const [i, n] of ["284", "603", "752", "4901", "86", "13570"].entries()) {
    const add = (kind, context, label, answer, group) =>
      rows.push({
        id: kind + i,
        lang: "markdown",
        group,
        file: "handoff.md",
        left: "# Handoff\n\n" + context + "\n\n" + label,
        right: "\n\n## Next steps",
        answer,
      });
    const key = ["OPS", "DOC", "ENG"][i % 3];
    const expected = key + "-" + n;
    add("plain", "The ticket number is " + n + ".", "Issue: ", expected, "known");
    add("bullet", "Track this change in ticket #" + n + ".", "- Issue: ", expected, "known");
    add(
      "noise",
      "Build 503 finished. The new ticket is " + n + ". The release is 2.1.",
      "**Issue:** ",
      expected,
      "known",
    );
    add(
      "prior",
      "Earlier issue: " + key + "-361. Use ticket " + n + " for this change.",
      "issue: ",
      expected,
      "known",
    );
    add(
      "absent",
      "Still waiting for a ticket to be assigned for the " +
        ["cache", "editor", "form", "export", "theme", "queue"][i] +
        " change.",
      "Issue: ",
      "",
      "unknown",
    );
    add("decoy", "Build " + n + " failed. No ticket has been opened.", "- Issue: ", "", "unknown");
    add(
      "owner",
      "The change belongs to team Maple. The ticket number is " + n + ".",
      "Owner: ",
      "Maple",
      "control",
    );
    add(
      "prose",
      "The ticket number is " + n + ". Our team owns the review.",
      "The next step is to ",
      "review the change.",
      "control",
    );
    for (const r of rows.slice(-8)) r.key = key;
  }
  return rows;
}

function request(r, arm) {
  const active = labelAtCursor.test(r.left.split("\n").at(-1));
  return guidedPrompt(
    {
      ...r,
      convention: "Issue references use the " + r.key + " project key and a hyphen.",
      example: "Issue: " + r.key + (arm === "format" ? "-<number>" : "-179"),
    },
    !active || arm === "base" ? "base" : arm === "rule" ? "rule" : "style",
  );
}
function flags(text) {
  return {
    numeric: /\d/.test(text),
    sample: /179/.test(text),
    placeholder: /<number>/i.test(text),
  };
}
module.exports = { arms, cases, request, flags };
