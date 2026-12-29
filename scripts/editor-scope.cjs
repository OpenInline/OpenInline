const { execFileSync } = require("node:child_process");
const { appendFileSync } = require("node:fs");

const guides = new Set([
  "mkdocs.yml",
  "requirements-docs.txt",
  "README.md",
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  "PRIVACY.md",
  "RELEASING.md",
  "SECURITY.md",
]);

// Only list published results and Node checks that validate the documentation.
// Other benchmark files can feed the editor harness or exercise runtime code.
const reportFiles = new Set([
  "benchmarks/hosted/claude.json",
  "benchmarks/hosted/first-attempts.json",
  "benchmarks/hosted/transport.json",
  "benchmarks/languages/java-fim.json",
  "benchmarks/markdown/fim-1.5b.json",
  "benchmarks/markdown/fim-7b.json",
  "test/benchmark-data.cjs",
  "test/benchmark-go.test.cjs",
  "test/benchmark-hosted.test.cjs",
  "test/benchmark-languages.test.cjs",
  "test/benchmark-markdown-fim.test.cjs",
  "test/benchmark-preview.test.cjs",
  "test/benchmark-release.test.cjs",
  "test/benchmark-servers.test.cjs",
]);

// Match known report names across releases. New inputs or scripts in the
// same directories must still run the editor matrix.
const releaseReport =
  /^benchmarks\/release-\d+\.\d+\/(?:(?:go|java|markdown|rust|typescript|editor)\.json|(?:timings|weights)\.tsv)$/;
const hostedReport = /^benchmarks\/hosted\/release-\d+\.\d+\.json$/;

function isDocumentation(file) {
  return (
    guides.has(file) ||
    reportFiles.has(file) ||
    releaseReport.test(file) ||
    hostedReport.test(file) ||
    file.startsWith("docs/") ||
    file.startsWith("docs-tools/") ||
    (file.startsWith("benchmarks/") && file.endsWith(".md"))
  );
}

function changedFiles(base) {
  // Compare the actual PR merge tree or push against its base. Include both
  // sides of a rename, even if a runtime file was moved into the docs.
  const output = execFileSync(
    "git",
    ["diff", "--no-renames", "--name-only", "-z", base, "HEAD", "--"],
    { encoding: "utf8" },
  );
  return output.split("\0").filter(Boolean);
}

function docsOnly(env, diff = changedFiles) {
  const { GITHUB_EVENT_NAME: event, GITHUB_REF: ref, DIFF_BASE: base } = env;
  const pr = event === "pull_request" && ref?.startsWith("refs/pull/");
  const main = event === "push" && ref === "refs/heads/main";
  if ((!pr && !main) || !/^[0-9a-f]{40}$/.test(base)) return false;

  try {
    const files = diff(base);
    return files.length > 0 && files.every(isDocumentation);
  } catch {
    // A shallow checkout may lack the previous tip of a multi-commit push.
    console.log("Cannot verify the complete diff. Running editor tests.");
    return false;
  }
}

if (require.main === module) {
  const skip = docsOnly(process.env);
  console.log(
    skip ? "Documentation only. Skipping VS Code editor tests." : "Running VS Code editor tests.",
  );
  appendFileSync(process.env.GITHUB_OUTPUT, "docs_only=" + skip + "\n");
}

module.exports = { docsOnly };
