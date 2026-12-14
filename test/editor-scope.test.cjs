const test = require("node:test");
const assert = require("node:assert/strict");
const { docsOnly } = require("../scripts/editor-scope.cjs");

const pr = {
  GITHUB_EVENT_NAME: "pull_request",
  GITHUB_REF: "refs/pull/23/merge",
  DIFF_BASE: "b".repeat(40),
};
const main = { ...pr, GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/heads/main" };
const docs = [
  "docs/models/index.md",
  "docs/assets/setup.gif",
  "README.md",
  "benchmarks/markdown/README.md",
];

test("only known documentation changes skip the editor matrix on PRs and main", () => {
  for (const env of [pr, main]) {
    assert.equal(
      docsOnly(env, () => docs),
      true,
    );
    for (const file of [
      "src/provider.ts",
      "package.json",
      "assets/open-cursor.png",
      "test/editor/run.cjs",
      ".github/workflows/ci.yml",
      "scripts/check-package.cjs",
      "unknown.md",
      "src/deleted.ts\ndocs/help.md",
    ]) {
      assert.equal(
        docsOnly(env, () => [...docs, file]),
        false,
        file,
      );
    }
  }
});

test("tags, unknown events and unavailable comparisons always run editor tests", () => {
  for (const overrides of [
    { GITHUB_REF: "refs/tags/v0.10.1" },
    { GITHUB_EVENT_NAME: "workflow_call" },
    { DIFF_BASE: "" },
    { DIFF_BASE: "--help" },
  ]) {
    assert.equal(
      docsOnly({ ...main, ...overrides }, () => docs),
      false,
    );
  }
  assert.equal(
    docsOnly(pr, () => []),
    false,
  );
  assert.equal(
    docsOnly(pr, () => {
      throw Error("base missing");
    }),
    false,
  );
});
