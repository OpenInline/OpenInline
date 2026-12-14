// The parent and the ARM companion run on the same push or pull_request event.
// Test jobs use read-only APIs. Only the trusted cleanup workflow changes a run.
const { execFileSync } = require("node:child_process");
const { appendFileSync } = require("node:fs");
const { setTimeout: sleep } = require("node:timers/promises");

const minute = 60_000;
const queueMs = 6 * minute;
const clock = { now: Date.now, wait: sleep };

// Leave time for checkout, artifact uploads and diagnostics inside each job.
// These deadlines fail the phase. Only choose() can interpret queue capacity.
const limits = {
  discovery: minute,
  selection: 7 * minute,
  package: 15 * minute,
  claim: 9 * minute,
  result: 18 * minute,
  retirement: 2 * minute,
};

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

function packageJob(all) {
  return all.find((j) => /^(checks \/ )?package$/.test(j.name));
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

function status(item) {
  if (!item) return "missing";
  return item.conclusion ?? item.status ?? "unknown";
}

function armState(worker, job) {
  const assigned = job?.runner_id || job?.runner_name ? "assigned" : "unassigned";
  return `run ${worker.id} attempt ${worker.run_attempt}, Apple silicon ${status(job)} (${assigned})`;
}

async function poll(phase, limit, read, time, interval = 10_000) {
  const deadline = time.now() + limit;
  let last = "no response";
  const observe = (state) => {
    last = state;
  };

  while (time.now() < deadline) {
    let result;
    try {
      result = read(observe);
    } catch (error) {
      throw Error(`${phase} failed (${last}). ${error.message}`, { cause: error });
    }

    const remaining = deadline - time.now();
    if (remaining < 0) break;
    if (result !== undefined) return result;
    if (!remaining) break;

    await time.wait(Math.min(interval, remaining));
  }

  throw Error(`Timed out during ${phase} after ${limit / 1000}s. Last observed ${last}.`);
}

function companion(get, run, path, time, title) {
  return poll(
    "companion discovery",
    limits.discovery,
    (observe) => {
      observe(`no matching ${path} for run ${run.id}`);
      return sibling(get, run, path, title);
    },
    time,
  );
}

// Retire the unused reservation when Intel finishes. GitHub counts a canceled
// check as red, so after a successful parent run, rerequest only its bookkeeping
// to record the ARM test as skipped.
async function settle(parent, get, post, wait = sleep, now = Date.now) {
  if (
    !["success", "failure", "cancelled"].includes(parent.conclusion) ||
    !["push", "pull_request"].includes(parent.event) ||
    ![".github/workflows/ci.yml", ".github/workflows/release.yml"].includes(parent.path)
  ) {
    return;
  }

  const intel = jobs(get, parent).find(
    (j) =>
      /^(checks \/ )?macOS editor$/.test(j.name) &&
      j.labels.length === 1 &&
      j.labels[0] === "macos-26-intel",
  );
  if (!intel || !["success", "failure", "cancelled", "timed_out"].includes(intel.conclusion)) {
    return;
  }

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

    worker = await poll(
      "ARM reservation retirement",
      limits.retirement,
      (observe) => {
        const current = get(path);
        observe(`run ${id} ${status(current)}`);
        if (current.status === "completed") return current;
      },
      { now, wait },
      5000,
    );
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

function selectRunner(get, worker, pkg, time) {
  return poll(
    "macOS runner selection",
    limits.selection,
    (observe) => {
      const all = jobs(get, worker);
      const prepare = all.find((j) => j.name === "Wait for verified VSIX");
      const job = all.find((j) => j.name === "Apple silicon");
      observe(`${armState(worker, job)}, preparation ${status(prepare)}`);

      if (prepare?.status === "completed" && prepare.conclusion !== "success") {
        throw Error("The ARM preparation job did not pass");
      }

      return choose(job, time.now(), Date.parse(pkg.completed_at), () =>
        get(`check-runs/${job.id}/annotations`),
      );
    },
    time,
  );
}

function packageReady(get, parent, time) {
  return poll(
    "verified VSIX preparation",
    limits.package,
    (observe) => {
      const current = get(`actions/runs/${parent.id}`);
      if (current.status === "completed" || current.run_attempt !== 1) return false;

      const all = jobs(get, current);
      const pkg = packageJob(all);
      const selector = all.find((job) => /^(checks \/ )?Select macOS runner$/.test(job.name));
      observe(
        `parent ${parent.id} ${status(current)}, package ${status(pkg)}, selection ${status(selector)}`,
      );
      if (pkg?.status !== "completed") return;
      if (pkg.conclusion !== "success") return false;

      // The parent owns the docs-only decision. Never reserve a Mac before
      // its selector actually starts, even if the package has finished.
      if (selector?.status === "completed") return false;
      if (selector?.status === "in_progress") return true;
    },
    time,
  );
}

function artifactClaim(get, parentId, key, time) {
  return poll(
    "VSIX claim",
    limits.claim,
    (observe) => {
      const { artifacts } = get(`actions/runs/${parentId}/artifacts?per_page=100`);
      const artifact = artifacts.find((a) => a.name === `macos-arm-${key}` && !a.expired);
      const intel = artifacts.some((a) => a.name === `macos-intel-${key}`);
      if (artifact && intel) throw Error("Conflicting macOS claims");
      if (artifact) return artifact;
      if (intel) return null;

      const parent = get(`actions/runs/${parentId}`);
      observe(`parent ${parentId} ${status(parent)}, no claim for ${key}`);
      if (parent.status === "completed") return null;
    },
    time,
  );
}

function testResult(get, worker, time) {
  return poll(
    "Apple silicon test result",
    limits.result,
    (observe) => {
      const job = jobs(get, worker).find((j) => j.name === "Apple silicon");
      observe(armState(worker, job));
      if (job?.status === "completed") return job;
    },
    time,
  );
}

async function handoff(mode, { env, get, output, summary, time = clock }) {
  const run = get(`actions/runs/${env.GITHUB_RUN_ID}`);
  const workerKey = (r) => `${r.id}-${r.run_attempt}`;

  if (mode === "select") {
    // GitHub only reruns the requested workflow, not independently triggered siblings.
    if (run.run_attempt > 1) return output("runner", "intel");
    const pkg = packageJob(jobs(get, run));
    if (pkg?.conclusion !== "success") throw Error("Expected a successful package job");

    const title = `Apple silicon ${env.GITHUB_REF} @ ${env.GITHUB_SHA}`;
    const worker = await companion(get, run, workerPath, time, title);
    const runner = await selectRunner(get, worker, pkg, time);
    output("worker", workerKey(worker));
    output("runner", runner);

    const message =
      runner === "arm"
        ? "Apple silicon acquired the editor test."
        : "Apple silicon was unavailable. Intel takes over.";
    summary(`${message} [Apple silicon run](${worker.html_url})\n`);
  } else if (mode === "prepare") {
    const parent = await companion(get, run, parentPath(env.GITHUB_REF), time);
    if (await packageReady(get, parent, time)) output("run", parent.id);
  } else if (mode === "source") {
    const parentId = env.SOURCE_RUN;
    if (!/^\d+$/.test(parentId)) throw Error("Missing source run");

    const claim = await artifactClaim(get, parentId, workerKey(run), time);
    if (claim) output("claim", claim.id);
  } else if (mode === "result") {
    if (!/^\d+-\d+$/.test(env.ARM_WORKER) || !/^\d+$/.test(env.ARM_CLAIM)) {
      throw Error("Missing ARM handoff");
    }

    const [id, run_attempt] = env.ARM_WORKER.split("-");
    const job = await testResult(get, { id, run_attempt }, time);
    requirePassed(job, env.ARM_CLAIM);
  } else {
    throw Error("Unknown macOS queue command");
  }
}

async function main(mode) {
  const env = process.env;
  // A stalled API call must not occupy the entire job timeout.
  const options = { encoding: "utf8", timeout: 20_000 };
  const get = (path) =>
    JSON.parse(execFileSync("gh", ["api", `repos/${env.GITHUB_REPOSITORY}/${path}`], options));

  if (mode === "settle") {
    if (!/^\d+$/.test(env.SOURCE_RUN)) throw Error("Missing parent run ID");
    return settle(get(`actions/runs/${env.SOURCE_RUN}`), get, (path) => {
      const args = ["api", "--method", "POST", `repos/${env.GITHUB_REPOSITORY}/${path}`];
      execFileSync("gh", args, options);
    });
  }

  return handoff(mode, {
    env,
    get,
    output: (key, value) => appendFileSync(env.GITHUB_OUTPUT, `${key}=${value}\n`),
    summary: (text) => appendFileSync(env.GITHUB_STEP_SUMMARY, text),
  });
}

if (require.main === module) {
  main(process.argv[2]).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { choose, requirePassed, sibling, settle, handoff };
