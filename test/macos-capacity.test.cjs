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

test("retire the matching unused reservation and clear its status only after Intel passes", async () => {
  const { settle } = require("../scripts/macos-capacity.cjs");
  function fixture() {
    const parent = {
      id: 10,
      path: ".github/workflows/ci.yml",
      event: "pull_request",
      head_sha: "abc",
      head_branch: "fix",
      head_repository: { id: 1 },
      created_at: "2026-01-01T00:00:00Z",
      conclusion: "success",
      run_attempt: 1,
    };
    const worker = {
      ...parent,
      id: 11,
      path: ".github/workflows/macos-arm.yml",
      status: "in_progress",
      conclusion: null,
    };
    const intel = { name: "macOS editor", labels: ["macos-26-intel"], conclusion: "success" };
    const arm = { name: "Apple silicon", status: "queued", runner_id: 0, steps: [] };
    const artifacts = [{ name: "macos-intel-11-1" }];
    const writes = [];
    const get = (path) => {
      if (path === "actions/runs/10/attempts/1/jobs?per_page=100") return { jobs: [intel] };
      if (path === "actions/runs/10/artifacts?per_page=100") return { artifacts };
      if (path === "actions/runs/11") return worker;
      if (path === "actions/runs/11/attempts/1/jobs?per_page=100") return { jobs: [arm] };
      assert.fail(path);
    };
    const post = (path) => {
      writes.push(path);
      if (path.endsWith("/cancel")) {
        worker.status = "completed";
        arm.status = "completed";
        arm.conclusion = "cancelled";
      }
    };
    return {
      parent,
      worker,
      intel,
      arm,
      artifacts,
      writes,
      run: () => settle(parent, get, post, async () => {}),
    };
  }
  for (const prefix of ["", "checks / "]) {
    const f = fixture();
    f.intel.name = prefix + "macOS editor";
    await f.run();
    assert.deepEqual(f.writes, ["actions/runs/11/cancel", "actions/runs/11/rerun"]);
  }
  const failed = fixture();
  failed.parent.conclusion = "failure";
  failed.intel.conclusion = "failure";
  await failed.run();
  assert.deepEqual(failed.writes, ["actions/runs/11/cancel"]);
  for (const change of [
    (f) => (f.intel.conclusion = "skipped"),
    (f) => (f.intel.labels = ["ubuntu-latest"]),
    (f) => (f.worker.head_sha = "unrelated"),
    (f) => (f.worker.run_attempt = 2),
    (f) => (f.worker.path = ".github/workflows/ci.yml"),
    (f) => f.artifacts.push({ name: "macos-arm-11-1" }),
    (f) => (f.artifacts[0].expired = true),
    (f) => (f.arm.runner_id = 42),
    (f) => {
      f.worker.status = "completed";
      f.arm.conclusion = "failure";
    },
    (f) => {
      f.worker.status = "completed";
      f.arm.conclusion = "cancelled";
      f.arm.steps = [{ name: "Test claimed VSIX 9", conclusion: "failure" }];
    },
  ]) {
    const f = fixture();
    change(f);
    await f.run();
    assert.deepEqual(f.writes, [], String(change));
  }
});
