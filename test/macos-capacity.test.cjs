const test = require("node:test");
const assert = require("node:assert/strict");
const { findSelector, retry } = require("../scripts/macos-capacity.cjs");

function fixture(prefix = "") {
  const mac = {
    id: 23,
    name: prefix + "editor (macos-latest, latest)",
    labels: ["macos-latest"],
    status: "completed",
    conclusion: "cancelled",
    runner_id: 0,
    runner_name: "",
    steps: [],
  };
  const jobs = [
    { id: 10, name: prefix + "package", conclusion: "success" },
    { id: 14, name: prefix + "Select macOS runner", conclusion: "success" },
    mac,
  ];
  if (prefix) jobs.push({ name: "draft", conclusion: "skipped" });
  const annotations = [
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
  const run = { run_attempt: 1, conclusion: "failure" };
  const get = (path) => {
    if (path === "actions/runs/8/attempts/1/jobs?per_page=100")
      return { jobs, total_count: jobs.length };
    if (path === "check-runs/23/annotations") return annotations;
    if (path === "actions/runs/8") return run;
    assert.fail(path);
  };
  return { jobs, mac, annotations, run, get };
}

test("only the selector is retried for confirmed CI and release capacity failures", () => {
  for (const prefix of ["", "checks / "]) {
    const { get } = fixture(prefix);
    const posts = [];
    assert.equal(findSelector(8, get), 14);
    assert.equal(
      retry(8, get, (path) => posts.push(path)),
      true,
    );
    assert.deepEqual(posts, ["actions/jobs/14/rerun"]);
  }
});

test("queueing, cancellations, other failures and subsequent attempts cannot request a retry", () => {
  for (const change of [
    (f) => (f.mac.status = "queued"),
    (f) => (f.mac.conclusion = "failure"),
    (f) => (f.mac.conclusion = "success"),
    (f) => f.mac.steps.push({ name: "npm test", conclusion: "failure" }),
    (f) => (f.mac.runner_id = 12),
    (f) => (f.mac.runner_name = "hosted"),
    (f) => (f.mac.labels = ["macos-26-intel"]),
    (f) => f.annotations.pop(),
    (f) => f.annotations.shift(),
    (f) => (f.annotations[0].path = "test.js"),
    (f) => (f.annotations[0].message = "The operation was canceled."),
    (f) => (f.jobs[0].conclusion = "failure"),
    (f) => f.jobs.splice(1, 1),
    (f) => f.jobs.push(f.mac),
    (f) => (f.run.run_attempt = 2),
    (f) => (f.run.conclusion = "cancelled"),
  ]) {
    const f = fixture();
    change(f);
    assert.equal(retry(8, f.get, assert.fail), false, String(change));
  }
});
