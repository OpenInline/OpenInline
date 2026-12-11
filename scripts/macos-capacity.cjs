// The parent and the ARM companion run on the same push or pull_request event.
// Test jobs use read-only APIs. Only the trusted cleanup workflow changes a run.
const { execFileSync } = require("node:child_process");
const { appendFileSync } = require("node:fs");
const { setTimeout: sleep } = require("node:timers/promises");

const queueMs = 6 * 60_000;
const workerPath = ".github/workflows/macos-arm.yml";
const parentPath = (ref) =>
  ref.startsWith("refs/tags/") ? ".github/workflows/release.yml" : ".github/workflows/ci.yml";

function sameEvent(run, other) {
  return (
    other.event === run.event &&
    other.head_sha === run.head_sha &&
    other.head_branch === run.head_branch &&
    (!run.pull_requests?.length ||
      !other.pull_requests?.length ||
      other.pull_requests.some((pr) => run.pull_requests.some((source) => source.id === pr.id))) &&
    other.head_repository?.id === run.head_repository.id &&
    Math.abs(Date.parse(other.created_at) - Date.parse(run.created_at)) < 60_000
  );
}

function sibling(get, run, path, title) {
  const query = new URLSearchParams({ event: run.event, head_sha: run.head_sha, per_page: "100" });
  const matches = get(`actions/runs?${query}`).workflow_runs.filter(
    (r) => r.path === path && (!title || r.display_title === title) && sameEvent(run, r),
  );
  if (matches.length > 1) throw Error("Ambiguous companion runs for this revision");
  return matches[0];
}

function jobs(get, run) {
  return get(`actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`).jobs;
}

function packageJob(get, run) {
  return jobs(get, run).find((j) => /^(checks \/ )?package$/.test(j.name));
}

function capacityFailure(job, annotations) {
  const messages = annotations.filter((a) => a.path === ".github");
  return (
    job.conclusion === "cancelled" &&
    !job.runner_id &&
    !job.runner_name &&
    !job.steps?.length &&
    messages.some(
      (a) =>
        a.annotation_level === "failure" &&
        a.message ===
          "The job was not acquired by Runner of type hosted even after multiple attempts",
    ) &&
    messages.some(
      (a) =>
        a.annotation_level === "notice" &&
        a.message.includes("Due to capacity constraints, jobs targeting macOS arm64 runners"),
    )
  );
}

function choose(job, now, eligibleAt, annotations) {
  if (job?.status === "completed") {
    if (job.conclusion === "cancelled" && capacityFailure(job, annotations())) return "intel";
    throw Error(`Apple silicon finished before receiving the VSIX (${job.conclusion})`);
  }
  if (job?.status === "in_progress" && (job.runner_id || job.runner_name)) return "arm";
  if (
    job?.status === "queued" &&
    !job.runner_id &&
    !job.runner_name &&
    now - Math.max(eligibleAt, Date.parse(job.created_at)) >= queueMs
  )
    return "intel";
}

function requirePassed(job, claim) {
  if (
    job.conclusion !== "success" ||
    !job.steps.some((s) => s.name === `Test claimed VSIX ${claim}` && s.conclusion === "success")
  ) {
    throw Error(
      `Apple silicon did not pass the editor suite for this artifact (${job.conclusion})`,
    );
  }
}

async function poll(read) {
  for (;;) {
    const result = read();
    if (result !== undefined) return result;
    await sleep(10_000);
  }
}

// Retire the unused reservation when Intel finishes. GitHub counts a canceled
// check as red, so after a successful parent run, rerequest only its bookkeeping
// to record the ARM test as skipped.
async function settle(parent, get, post, wait = sleep) {
  if (
    !["success", "failure", "cancelled"].includes(parent.conclusion) ||
    !["push", "pull_request"].includes(parent.event) ||
    ![".github/workflows/ci.yml", ".github/workflows/release.yml"].includes(parent.path)
  )
    return;
  const intel = jobs(get, parent).find(
    (j) =>
      /^(checks \/ )?macOS editor$/.test(j.name) &&
      j.labels.length === 1 &&
      j.labels[0] === "macos-26-intel",
  );
  if (!intel || !["success", "failure", "cancelled", "timed_out"].includes(intel.conclusion))
    return;
  const { artifacts } = get(`actions/runs/${parent.id}/artifacts?per_page=100`);
  const tickets = artifacts.filter((a) => !a.expired && /^macos-intel-\d+-1$/.test(a.name));
  if (tickets.length !== 1 || artifacts.some((a) => a.name.startsWith("macos-arm-"))) return;
  const [, , id] = tickets[0].name.split("-");
  const path = `actions/runs/${id}`;
  let worker = get(path);
  if (worker.path !== workerPath || worker.run_attempt !== 1 || !sameEvent(parent, worker)) return;
  const arm = jobs(get, worker).find((j) => j.name === "Apple silicon");
  if (!arm) return;
  if (worker.status !== "completed") {
    // An assigned worker sees the Intel ticket and exits on its own.
    if (arm.runner_id || arm.runner_name) return;
    if (arm.status !== "queued") return;
    try {
      post(`${path}/cancel`);
    } catch (error) {
      if (get(path).status !== "completed") throw error;
    }
    for (let i = 0; i < 24 && worker.status !== "completed"; i++) {
      await wait(5000);
      worker = get(path);
    }
    if (worker.status !== "completed") throw Error("Timed out retiring the ARM reservation");
  }
  const final = jobs(get, worker).find((j) => j.name === "Apple silicon");
  if (
    parent.conclusion === "success" &&
    intel.conclusion === "success" &&
    worker.run_attempt === 1 &&
    final?.conclusion === "cancelled" &&
    !final.steps?.some(
      (s) => s.name.startsWith("Test claimed VSIX") && s.conclusion && s.conclusion !== "skipped",
    )
  ) {
    post(`${path}/rerun`);
    console.log(`Retired unused ARM reservation ${id} after Intel passed for run ${parent.id}.`);
  }
}

async function main(mode) {
  const env = process.env;
  const get = (path) =>
    JSON.parse(
      execFileSync("gh", ["api", `repos/${env.GITHUB_REPOSITORY}/${path}`], { encoding: "utf8" }),
    );
  const output = (key, value) => appendFileSync(env.GITHUB_OUTPUT, `${key}=${value}\n`);
  if (mode === "settle") {
    if (!/^\d+$/.test(env.SOURCE_RUN)) throw Error("Missing parent run ID");
    return settle(get(`actions/runs/${env.SOURCE_RUN}`), get, (path) => {
      execFileSync("gh", ["api", "--method", "POST", `repos/${env.GITHUB_REPOSITORY}/${path}`]);
    });
  }
  const run = get(`actions/runs/${env.GITHUB_RUN_ID}`);
  const workerKey = (r) => `${r.id}-${r.run_attempt}`;
  if (mode === "select") {
    // GitHub only reruns the requested workflow, not independently triggered siblings.
    if (run.run_attempt > 1) return output("runner", "intel");
    const pkg = packageJob(get, run);
    if (pkg?.conclusion !== "success") throw Error("Expected a successful package job");
    const title = `Apple silicon ${env.GITHUB_REF} @ ${env.GITHUB_SHA}`;
    const worker = await poll(() => sibling(get, run, workerPath, title));
    const runner = await poll(() => {
      const job = jobs(get, worker).find((j) => j.name === "Apple silicon");
      return choose(job, Date.now(), Date.parse(pkg.completed_at), () =>
        get(`check-runs/${job.id}/annotations`),
      );
    });
    output("worker", workerKey(worker));
    output("runner", runner);
    const url = worker.html_url;
    const message =
      runner === "arm"
        ? "Apple silicon acquired the editor test."
        : "Apple silicon was unavailable. Intel takes over.";
    appendFileSync(env.GITHUB_STEP_SUMMARY, `${message} [Apple silicon run](${url})\n`);
  } else if (mode === "prepare") {
    const parent = await poll(() => sibling(get, run, parentPath(env.GITHUB_REF)));
    const ready = await poll(() => {
      const current = get(`actions/runs/${parent.id}`);
      if (current.status === "completed" || current.run_attempt !== 1) return false;
      const pkg = packageJob(get, current);
      if (pkg?.status === "completed") return pkg.conclusion === "success";
    });
    if (ready) output("run", parent.id);
  } else if (mode === "source") {
    const parentId = env.SOURCE_RUN;
    if (!/^\d+$/.test(parentId)) throw Error("Missing source run");
    const key = workerKey(run);
    const claim = await poll(() => {
      const { artifacts } = get(`actions/runs/${parentId}/artifacts?per_page=100`);
      const artifact = artifacts.find((a) => a.name === `macos-arm-${key}` && !a.expired);
      if (artifact) return artifact;
      if (artifacts.some((a) => a.name === `macos-intel-${key}`)) return null;
      if (get(`actions/runs/${parentId}`).status === "completed") return null;
    });
    if (claim) {
      output("claim", claim.id);
    }
  } else if (mode === "result") {
    if (!/^\d+-\d+$/.test(env.ARM_WORKER) || !/^\d+$/.test(env.ARM_CLAIM))
      throw Error("Missing ARM handoff");
    const [id, run_attempt] = env.ARM_WORKER.split("-");
    const job = await poll(() => {
      const job = jobs(get, { id, run_attempt }).find((j) => j.name === "Apple silicon");
      if (job?.status === "completed") return job;
    });
    requirePassed(job, env.ARM_CLAIM);
  } else {
    throw Error("Unknown macOS queue command");
  }
}

if (require.main === module)
  main(process.argv[2]).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
module.exports = { choose, requirePassed, sibling, settle };
