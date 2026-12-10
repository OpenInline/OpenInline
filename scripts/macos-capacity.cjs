// The retry workflow runs on the default branch. Treat all job metadata as data.
const { execFileSync } = require("node:child_process");
const { appendFileSync } = require("node:fs");

function capacityFailure(job, annotations) {
  return (
    job.status === "completed" &&
    job.conclusion === "cancelled" &&
    job.labels.length === 1 &&
    job.labels[0] === "macos-latest" &&
    job.runner_id === 0 &&
    !job.runner_name &&
    job.steps.length === 0 &&
    annotations.some(
      (a) =>
        a.path === ".github" &&
        a.annotation_level === "failure" &&
        a.message ===
          "The job was not acquired by Runner of type hosted even after multiple attempts",
    ) &&
    annotations.some(
      (a) =>
        a.path === ".github" &&
        a.annotation_level === "notice" &&
        a.message.includes("Due to capacity constraints, jobs targeting macOS arm64 runners"),
    )
  );
}

function findSelector(runId, get) {
  const { jobs, total_count } = get(`actions/runs/${runId}/attempts/1/jobs?per_page=100`);
  if (total_count !== jobs.length) return;
  const mac = jobs.filter((j) => /^(checks \/ )?editor \(macos-latest, latest\)$/.test(j.name));
  if (mac.length !== 1) return;
  const [job] = mac;
  const prefix = job.name.startsWith("checks / ") ? "checks / " : "";
  const selectors = jobs.filter((j) => j.name === prefix + "Select macOS runner");
  if (selectors.length !== 1 || selectors[0].conclusion !== "success") return;
  // A release draft is skipped until the reusable checks workflow succeeds.
  if (
    jobs.some(
      (j) =>
        j !== job &&
        j.conclusion !== "success" &&
        !(prefix && j.name === "draft" && j.conclusion === "skipped"),
    )
  )
    return;
  if (job.conclusion !== "cancelled") return;
  if (capacityFailure(job, get(`check-runs/${job.id}/annotations`))) return selectors[0].id;
}

function retry(runId, get, post) {
  const selector = findSelector(runId, get);
  if (!selector) return false;
  const current = get(`actions/runs/${runId}`);
  if (current.run_attempt !== 1 || current.conclusion !== "failure") return false;
  post(`actions/jobs/${selector}/rerun`);
  return true;
}

function main(mode) {
  const { GITHUB_REPOSITORY, GITHUB_RUN_ID, SOURCE_RUN, GITHUB_OUTPUT } = process.env;
  const runId = mode === "retry" ? SOURCE_RUN : GITHUB_RUN_ID;
  if (!/^\d+$/.test(runId)) throw Error("Expected a numeric run ID");
  const api = (path, ...args) =>
    execFileSync("gh", ["api", `repos/${GITHUB_REPOSITORY}/${path}`, ...args], {
      encoding: "utf8",
    });
  const get = (path) => JSON.parse(api(path));
  if (mode === "select") {
    const selector = findSelector(runId, get);
    const label = selector ? "macos-26-intel" : "macos-latest";
    console.log(`Selected ${label} for run ${runId}`);
    appendFileSync(GITHUB_OUTPUT, `label=${label}\n`);
  } else if (mode === "retry" && retry(runId, get, (path) => api(path, "--method", "POST"))) {
    console.log(`Requested Intel retry for run ${runId} after an Apple silicon capacity failure.`);
  } else {
    console.log("No eligible macOS capacity failure.");
  }
}

if (require.main === module) main(process.argv[2]);
module.exports = { findSelector, retry };
