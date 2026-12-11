const test = require("node:test");
const assert = require("node:assert/strict");
const { choose, requirePassed, sibling } = require("../scripts/macos-capacity.cjs");

const queued = {
  status: "queued",
  runner_id: 0,
  runner_name: "",
  steps: [],
  created_at: new Date(1000).toISOString(),
};
const arm = { ...queued, status: "in_progress", runner_id: 42, runner_name: "hosted" };
const noAnnotations = () => assert.fail("Unexpected annotation lookup");

test("six minutes starts when both the package and ARM job are ready", () => {
  for (const eligible of [0, 90_000]) {
    const deadline = Math.max(eligible, 1000) + 360_000;
    assert.equal(choose(queued, deadline - 1, eligible, noAnnotations), undefined);
    assert.equal(choose(queued, deadline, eligible, noAnnotations), "intel");
    assert.equal(choose(arm, deadline, eligible, noAnnotations), "arm");
    assert.equal(
      choose({ ...queued, runner_id: 42 }, deadline, eligible, noAnnotations),
      undefined,
    );
    assert.equal(choose(undefined, deadline, eligible, noAnnotations), undefined);
  }
});

test("only a confirmed unassigned capacity cancellation can hand off early", () => {
  const messages = [
    {
      path: ".github",
      annotation_level: "failure",
      message: "The job was not acquired by Runner of type hosted even after multiple attempts",
    },
    {
      path: ".github",
      annotation_level: "notice",
      message:
        "Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times.",
    },
  ];
  const done = { ...queued, status: "completed", conclusion: "cancelled" };
  assert.equal(
    choose(done, 2000, 1000, () => messages),
    "intel",
  );
  for (const job of [
    { ...done, runner_id: 42 },
    { ...done, steps: [{ name: "npm test" }] },
    { ...done, conclusion: "failure" },
    { ...done, conclusion: "timed_out" },
  ]) {
    assert.throws(() => choose(job, 999_999, 1000, () => messages), /finished/);
  }
  assert.throws(() => choose(done, 999_999, 1000, () => []), /finished/);
});

test("the gate requires success from the test that received this run's artifact", () => {
  const step = { name: "Test claimed VSIX 42", conclusion: "success" };
  requirePassed({ conclusion: "success", steps: [step] }, "42");
  for (const conclusion of ["failure", "cancelled", "timed_out", "skipped"]) {
    assert.throws(() => requirePassed({ conclusion, steps: [step] }, "42"), /did not pass/);
    assert.throws(
      () => requirePassed({ conclusion: "success", steps: [{ ...step, conclusion }] }, "42"),
      /did not pass/,
    );
  }
  assert.throws(
    () => requirePassed({ conclusion: "success", steps: [step] }, "43"),
    /did not pass/,
  );
});

test("select the companion for this event and reject ambiguous runs", () => {
  const run = {
    event: "pull_request",
    head_repository: { id: 1 },
    head_sha: "a",
    head_branch: "fix",
    created_at: "2026-01-01T00:00:00Z",
  };
  const worker = { ...run, path: "worker.yml", display_title: "pull/8 @ merge-sha", id: 2 };
  const others = [
    { event: "push" },
    { head_sha: "b" },
    { head_repository: { id: 2 } },
    { head_branch: "main" },
    { created_at: "2026-01-02T00:00:00Z" },
    { display_title: "pull/7 @ merge-sha" },
    { path: "other.yml" },
  ].map((diff) => ({ ...worker, ...diff }));
  const find = (runs) =>
    sibling(() => ({ workflow_runs: runs }), run, worker.path, worker.display_title);
  assert.equal(find(others), undefined);
  assert.equal(find([...others, worker]), worker);
  assert.throws(() => find([worker, { ...worker, id: 3 }]), /Ambiguous/);
});
