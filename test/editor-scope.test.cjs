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
  "docs-tools/check.py",
  "docs-tools/reference.py",
  "mkdocs.yml",
  "requirements-docs.txt",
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

test("published scores and their documentation checks can skip the editor matrix", () => {
  const records = [
    "benchmarks/hosted/claude.json",
    "benchmarks/hosted/first-attempts.json",
    "benchmarks/hosted/transport.json",
    "benchmarks/hosted/release-0.13.json",
    "benchmarks/languages/java-fim.json",
    "benchmarks/markdown/fim-1.5b.json",
    "benchmarks/markdown/fim-7b.json",
  ];
  const checks = [
    "test/benchmark-hosted.test.cjs",
    "test/benchmark-languages.test.cjs",
    "test/benchmark-markdown-fim.test.cjs",
    "test/benchmark-release.test.cjs",
  ];

  for (const env of [pr, main]) {
    for (const files of [records, checks, [...docs, ...records, ...checks]]) {
      assert.equal(
        docsOnly(env, () => files),
        true,
      );
    }
  }
});

test("release reports can ship with the guides without starting VS Code", () => {
  const reports = [
    "benchmarks/release-0.11/go.json",
    "benchmarks/release-0.11/java.json",
    "benchmarks/release-0.11/markdown.json",
    "benchmarks/release-0.13/rust.json",
    "benchmarks/release-0.13/typescript.json",
    "benchmarks/release-0.13/editor.json",
    "benchmarks/release-0.13/timings.tsv",
    "benchmarks/release-0.13/weights.tsv",
    "benchmarks/release-1.0/editor.json",
  ];

  for (const env of [pr, main]) {
    assert.equal(
      docsOnly(env, () => reports),
      true,
    );
    assert.equal(
      docsOnly(env, () => [...docs, ...reports]),
      true,
    );
  }
});

test("benchmark inputs, runtime tests and CI changes still require VS Code", () => {
  const report = ["benchmarks/markdown/fim-1.5b.json", "test/benchmark-markdown-fim.test.cjs"];

  for (const file of [
    "benchmarks/markdown/cases.json",
    "benchmarks/markdown/fim-next.json",
    "benchmarks/markdown/run.cjs",
    "benchmarks/release-0.13/cases.json",
    "benchmarks/release-0.13/fixtures/editor.json",
    "benchmarks/release-0.13/grade.cjs",
    "benchmarks/release-0.13/inputs.tsv",
    "benchmarks/release-next/editor.json",
    "benchmarks/hosted/prompts.json",
    "benchmarks/hosted/release-0.13.json.bak",
    "test/benchmark-new.test.cjs",
    "test/responses-benchmark.test.cjs",
    "test/editor/fixture.cjs",
    "scripts/editor-scope.cjs",
    "src/provider.ts",
  ]) {
    assert.equal(
      docsOnly(pr, () => [...report, file]),
      false,
      file,
    );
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
