// Only run the reviewed fixtures, never a generated completion.
const apps = require("./cases.cjs");
const { execFileSync } = require("node:child_process");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { mkdtempSync, writeFileSync, rmSync } = require("node:fs");
const assert = require("node:assert/strict");
const cwd = mkdtempSync(join(tmpdir(), "openinline-cli-"));
const env = {
  ...process.env,
  GOFLAGS: "",
  GOENV: "off",
  GOWORK: "off",
  GOPROXY: "off",
  GOTOOLCHAIN: "local",
  GOMAXPROCS: "2",
  CGO_ENABLED: "0",
};
let count = 0;
try {
  for (const { id, source, checks } of apps) {
    const exe = join(cwd, process.platform === "win32" ? id + ".exe" : id);
    writeFileSync(join(cwd, "main.go"), source);
    execFileSync("go", ["build", "-p", "1", "-o", exe, "main.go"], { cwd, env, timeout: 120000 });
    for (const [input, expected] of checks) {
      assert.equal(
        execFileSync(exe, [], { cwd, env, input, encoding: "utf8", timeout: 5000 }),
        expected,
        id,
      );
      count++;
    }
  }
  console.log(apps.length + " programs and " + count + " reference checks passed.");
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
