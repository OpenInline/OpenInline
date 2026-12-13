// Only the reviewed, checked-in fixtures are compiled. Never feed model output to rustc.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, writeFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const cases = require("./rust.json");

const programs = [];
for (const [index, row] of cases.entries()) {
  assert.equal(row.source.split("<gap>").length, 2);
  for (const key of ["answer", "alternative", "wrong"]) {
    const body = row.source.replace("<gap>", () => row[key]);
    const expected = key !== "wrong";
    programs.push(`#[allow(unused_variables)]
    mod case_${index}_${key} {
      ${body}
      #[test] fn verify() {
          assert_eq!((${row.check}), ${expected}, "${row.id}");
      }
    }`);
  }
}

const dir = mkdtempSync(join(tmpdir(), "openinline-rust-"));
try {
  const source = join(dir, "pilot.rs");
  const binary = join(dir, process.platform === "win32" ? "pilot.exe" : "pilot");
  writeFileSync(source, programs.join("\n"));
  const opts = { cwd: dir, stdio: "inherit", timeout: 30000 };
  execFileSync("rustc", ["--edition", "2024", "--test", "-o", binary, source], opts);
  execFileSync(binary, ["--test-threads=1", "--quiet"], opts);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
