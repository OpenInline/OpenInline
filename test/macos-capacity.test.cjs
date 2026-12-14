const test = require("node:test");
const assert = require("node:assert/strict");
const { choose, requirePassed, sibling, handoff } = require("../scripts/macos-capacity.cjs");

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
  function fixture(cancelCompletes = true) {
    let elapsed = 0;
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
      if (cancelCompletes && path.endsWith("/cancel")) {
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
      run: () =>
        settle(
          parent,
          get,
          post,
          async (ms) => {
            elapsed += ms;
          },
          () => elapsed,
        ),
    };
  }
  for (const prefix of ["", "checks / "]) {
    const f = fixture();
    f.intel.name = prefix + "macOS editor";
    await f.run();
    assert.deepEqual(f.writes, ["actions/runs/11/cancel", "actions/runs/11/rerun"]);
  }
  const stalled = fixture(false);
  await assert.rejects(stalled.run(), /reservation retirement after 120s.*run 11 in_progress/);
  assert.deepEqual(stalled.writes, ["actions/runs/11/cancel"]);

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

function workflow(mode) {
  const event = {
    event: "push",
    head_repository: { id: 1 },
    head_sha: "abc",
    head_branch: "main",
    created_at: new Date(1000).toISOString(),
    status: "in_progress",
    run_attempt: 1,
  };
  const parent = { ...event, id: 10, path: ".github/workflows/ci.yml" };
  const worker = {
    ...event,
    id: 11,
    path: ".github/workflows/macos-arm.yml",
    display_title: "Apple silicon refs/heads/main @ abc",
  };
  const pkg = {
    name: "package",
    status: "completed",
    conclusion: "success",
    completed_at: event.created_at,
  };
  const state = {
    parent,
    worker,
    pkg,
    runs: [parent, worker],
    selector: { name: "Select macOS runner", status: "in_progress" },
    prepare: { name: "Wait for verified VSIX", status: "completed", conclusion: "success" },
    job: { ...queued, name: "Apple silicon" },
    artifacts: [],
    outputs: {},
    elapsed: 0,
  };
  const env = {
    GITHUB_RUN_ID: mode === "prepare" || mode === "source" ? "11" : "10",
    GITHUB_REF: "refs/heads/main",
    GITHUB_SHA: "abc",
    SOURCE_RUN: "10",
    ARM_WORKER: "11-1",
    ARM_CLAIM: "42",
  };

  function get(path) {
    if (path === "actions/runs/10") return parent;
    if (path === "actions/runs/11") return worker;
    if (path.startsWith("actions/runs?")) return { workflow_runs: state.runs };
    if (path === "actions/runs/10/attempts/1/jobs?per_page=100")
      return { jobs: [pkg, state.selector].filter(Boolean) };
    if (path === "actions/runs/11/attempts/1/jobs?per_page=100") {
      return { jobs: [state.prepare, state.job].filter(Boolean) };
    }
    if (path === "actions/runs/10/artifacts?per_page=100") return { artifacts: state.artifacts };
    assert.fail(path);
  }

  state.run = () =>
    handoff(mode, {
      env,
      get,
      time: {
        now: () => 1000 + state.elapsed,
        wait: async (ms) => {
          state.elapsed += ms;
          state.onWait?.();
        },
      },
      output: (key, value) => {
        state.outputs[key] = value;
      },
      summary: () => {},
    });

  return state;
}

test("missing companion, missing ARM job and unclear assignment fail without selecting Intel", async () => {
  const missing = workflow("select");
  missing.runs = [];
  await assert.rejects(missing.run(), /companion discovery.*no matching .*macos-arm.yml/);
  assert.equal(missing.elapsed, 60_000);
  assert.deepEqual(missing.outputs, {});

  for (const job of [undefined, { ...queued, runner_id: 42, name: "Apple silicon" }]) {
    const f = workflow("select");
    f.job = job;
    await assert.rejects(
      f.run(),
      job ? /runner selection.*queued \(assigned\)/ : /runner selection.*Apple silicon missing/,
    );
    assert.equal(f.elapsed, 7 * 60_000);
    assert.deepEqual(f.outputs, {});
  }
});

test("failed ARM preparation stops selection immediately, before the queue threshold", async () => {
  const f = workflow("select");
  f.prepare.conclusion = "failure";
  f.job = undefined;
  await assert.rejects(f.run(), /runner selection.*preparation failure/);
  assert.equal(f.elapsed, 0);
  assert.deepEqual(f.outputs, {});
});

test("the real queue threshold, late assignment and manual rerun still select their runners", async () => {
  const reserved = workflow("select");
  await reserved.run();
  assert.equal(reserved.elapsed, 6 * 60_000);
  assert.deepEqual(reserved.outputs, { worker: "11-1", runner: "intel" });

  const assigned = workflow("select");
  assigned.onWait = () => {
    if (assigned.elapsed === 350_000) Object.assign(assigned.job, arm);
  };
  await assigned.run();
  assert.equal(assigned.elapsed, 350_000);
  assert.deepEqual(assigned.outputs, { worker: "11-1", runner: "arm" });

  const retry = workflow("select");
  retry.parent.run_attempt++;
  await retry.run();
  assert.deepEqual(retry.outputs, { runner: "intel" });
  assert.equal(retry.elapsed, 0);
});

test("each package, claim and result deadline identifies its last observed state", async () => {
  const prepare = workflow("prepare");
  prepare.pkg.status = "in_progress";
  prepare.pkg.conclusion = null;
  await assert.rejects(prepare.run(), /VSIX preparation.*parent 10.*package in_progress/);
  assert.equal(prepare.elapsed, 15 * 60_000);
  assert.deepEqual(prepare.outputs, {});

  const source = workflow("source");
  await assert.rejects(source.run(), /VSIX claim.*parent 10.*no claim for 11-1/);
  assert.equal(source.elapsed, 9 * 60_000);
  assert.deepEqual(source.outputs, {});

  const result = workflow("result");
  Object.assign(result.job, arm);
  await assert.rejects(result.run(), /test result.*run 11 attempt 1.*in_progress \(assigned\)/);
  assert.equal(result.elapsed, 18 * 60_000);
});

test("only an unambiguous claim on a verified package can complete the ARM handoff", async () => {
  const prepare = workflow("prepare");
  await prepare.run();
  assert.deepEqual(prepare.outputs, { run: 10 });

  const source = workflow("source");
  source.artifacts.push({ name: "macos-arm-11-1", id: 42 });
  await source.run();
  assert.deepEqual(source.outputs, { claim: 42 });

  const conflict = workflow("source");
  conflict.artifacts.push(...source.artifacts, { name: "macos-intel-11-1" });
  await assert.rejects(conflict.run(), /Conflicting macOS claims/);
  assert.deepEqual(conflict.outputs, {});

  const result = workflow("result");
  Object.assign(result.job, {
    status: "completed",
    conclusion: "success",
    steps: [{ name: "Test claimed VSIX 42", conclusion: "success" }],
  });
  await result.run();
  result.job.conclusion = "failure";
  await assert.rejects(result.run(), /did not pass/);
});

test("the ARM companion waits for the parent decision and never reserves a Mac for skipped editors", async () => {
  const docs = workflow("prepare");
  docs.selector = undefined;
  docs.onWait = () => {
    docs.selector = { name: "Select macOS runner", status: "completed", conclusion: "skipped" };
  };
  await docs.run();
  assert.deepEqual(docs.outputs, {});
  assert.equal(docs.elapsed, 10000);

  const release = workflow("prepare");
  release.pkg.name = "checks / package";
  release.selector = { name: "checks / Select macOS runner", status: "queued" };
  release.onWait = () => {
    release.selector.status = "in_progress";
  };
  await release.run();
  assert.equal(release.elapsed, 10000);
  assert.deepEqual(release.outputs, { run: 10 });
});
