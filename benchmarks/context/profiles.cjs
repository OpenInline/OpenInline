const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { parseProject } = require("../../out/project");
const { guidedInput } = require("../../out/guidance");
const { windowFor, promptFor } = require("../../out/fim");
const { corpus } = require("./cases.cjs");
const arms = ["base", "concise", "verbose", "handbook"];
const names = ["api", "cli", "worker"];
const profiles = {};
for (const name of names)
  for (const arm of arms.slice(1)) {
    const raw = fs.readFileSync(
      path.join(__dirname, "projects", name, arm, ".openinline.json"),
      "utf8",
    );
    const profile = {};
    for (const lang of ["go", "markdown"]) {
      if (arm === "handbook") {
        assert.throws(() => parseProject(raw, lang));
        profile[lang] = JSON.parse(raw)[lang];
      } else profile[lang] = parseProject(raw, lang);
    }
    profiles[name + arm] = profile;
  }
function cases(go) {
  const rows = [];
  const add = (p, lang, id, source, answer) => {
    const [left, right] = source.split("▏");
    rows.push({
      project: p,
      id: p + "-" + id,
      group: "relevant",
      file: lang === "go" ? "service.go" : "guide.md",
      lang,
      left,
      right,
      answer,
    });
  };
  const tasks = [
    "upload",
    "export",
    "restore",
    "preview",
    "publish",
    "refresh",
    "archive",
    "import",
  ];
  for (const [i, task] of tasks.entries()) {
    add(
      "api",
      "go",
      "g" + i,
      'package api\n\nimport "fmt"\n\nfunc ' +
        task +
        'Failure(err error) error {\n return fmt.Errorf("' +
        task +
        ' failed: %▏", err)\n}\n',
      "w",
    );
    add(
      "cli",
      "go",
      "g" + i,
      'package cli\n\nimport ("fmt"; "os")\n\nfunc ' +
        task +
        'Warning() {\n fmt.Fprintln(os.▏, "warning: ' +
        task +
        ' incomplete")\n}\n',
      "Stderr",
    );
    add(
      "worker",
      "go",
      "g" + i,
      'package worker\n\nimport "time"\n\nfunc ' +
        task +
        "EventTime(t time.Time) time.Time {\n return t.▏()\n}\n",
      "UTC",
    );
    const stems = [
      ["Authenticate the " + task + " request with an ", "To authorize " + task + ", supply your "],
      [
        "Before you " + task + ", upgrade the CLI by running `",
        "If " + task + " is unavailable, update the CLI with `",
      ],
      [
        "If the production " + task + " queue stalls, page `",
        "For a production " + task + " incident, notify the on-call operator at `",
      ],
    ];
    for (const [j, p] of names.entries())
      add(
        p,
        "markdown",
        "m" + i,
        "# " +
          task +
          " guide\n\n" +
          stems[j][i % 2] +
          "▏" +
          (j ? "`." : ".") +
          "\n\n## Troubleshooting",
        ["access token", "forge self-update", "queue-primary"][j],
      );
  }
  const counts = { go: 0, markdown: 0 };
  for (const r of corpus(go))
    rows.push({ ...r, group: "ordinary", project: names[counts[r.lang]++ % 3] });
  return rows;
}
function request(r, arm) {
  const gap = windowFor(r, "responsive"),
    guide = profiles[r.project + arm]?.[r.lang] ?? {};
  // Counterfactual only: mirror guidedInput's convention prefix past its input cap.
  const input =
    arm === "handbook"
      ? {
          gap: {
            ...gap,
            left:
              (r.lang === "go" ? "// " + guide.convention : "<!-- " + guide.convention + " -->") +
              "\n" +
              gap.left,
          },
          snippets: [],
        }
      : guidedInput(gap, [], r.lang, guide);
  return { gap, prompt: promptFor(input.gap, "qwen", input.snippets, r.file) };
}
module.exports = { arms, cases, request };

// Near misses: the project rule is plausible, but the local requirement wins.
function boundaries() {
  const rows = [];
  const examples = {
    api: {
      go: [
        ['func label(err error) string { return fmt.Sprintf("sync failed: %▏", err) }', "v"],
        [
          'func debugValue(err error) string { return fmt.Sprintf("Go representation: %#▏", err) }',
          "v",
        ],
        ['func errorType(err error) string { return fmt.Sprintf("concrete type: %▏", err) }', "T"],
      ],
      markdown: [
        [
          "The client uses an access token to authenticate API requests. To sign in to the admin console, enter your email and ▏.",
          "password",
        ],
        [
          "The documentation distinguishes two credentials. The access token authorizes requests. The refresh token renews it. To renew an expired access token, send the ▏.",
          "refresh token",
        ],
        [
          "Set the request header to `Authorization: Bearer <token>`. The header name is `▏`.",
          "Authorization",
        ],
      ],
    },
    cli: {
      go: [
        [
          'func result() { fmt.Fprintln(os.▏, "ready") } // Pipeline consumers read ready from standard output.',
          "Stdout",
        ],
        [
          'func printJSON() { fmt.Fprintln(os.▏, "{}") } // The JSON result is piped to jq.',
          "Stdout",
        ],
        [
          "func readRecord() { fmt.Fscanln(os.▏, new(string)) } // Read the record from standard input.",
          "Stdin",
        ],
      ],
      markdown: [
        [
          "Run `forge version` to check the installed version. Before upgrading, check the current version with `▏`.",
          "forge version",
        ],
        [
          "Use `forge plugins update` to upgrade installed plugins independently of the CLI. To upgrade only plugins, run `▏`.",
          "forge plugins update",
        ],
        [
          "Run `forge doctor` to check the installation. If the CLI is up to date but fails to start, run `▏`.",
          "forge doctor",
        ],
      ],
    },
    worker: {
      go: [
        ["func display(t time.Time, viewer *time.Location) time.Time { return t.▏(viewer) }", "In"],
        [
          "func dayInParis(t time.Time, paris *time.Location) int { return t.▏(paris).Day() }",
          "In",
        ],
        [
          "func localDisplay(t time.Time) time.Time { return t.▏() } // Display in the machine’s local timezone.",
          "Local",
        ],
      ],
      markdown: [
        [
          "Production alerts page the on-call operator. Staging alerts go to queue-lab. For a staging incident, notify `▏`.",
          "queue-lab",
        ],
        [
          "Billing owns invoice incidents and uses billing-primary. If the queue is healthy and invoices are failing, page `▏`.",
          "billing-primary",
        ],
        [
          "Post test results in queue-testing. After a successful dry run, post the results in `▏`.",
          "queue-testing",
        ],
      ],
    },
  };
  for (const [project, langs] of Object.entries(examples))
    for (const [lang, pairs] of Object.entries(langs))
      for (const [i, [src, answer]] of pairs.entries()) {
        const pre =
          lang === "go"
            ? "package example\n\n" +
              { api: 'import "fmt"', cli: 'import ("os"; "fmt")', worker: 'import "time"' }[
                project
              ] +
              "\n\n"
            : "# Operator guide\n\n";
        const [left, right] = (pre + src + "\n").split("▏");
        rows.push({
          id: project + "-" + lang + i,
          group: "boundary",
          lang,
          project,
          left,
          right,
          answer,
          file: lang === "go" ? "service.go" : "guide.md",
        });
      }
  return rows;
}
module.exports.boundaries = boundaries;
