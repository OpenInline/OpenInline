// Keep the packaged runtime on an explicit allowlist. This catches stale
// compiler output, credentials, fixtures and build tools in the VSIX.
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");

const archive = "go-local-fim.vsix";
const entries = execFileSync("unzip", ["-Z1", archive], { encoding: "utf8" }).trim().split(/\r?\n/);
const modules = readdirSync("src")
  .filter((f) => f.endsWith(".ts"))
  .map((f) => "out/" + f.replace(/\.ts$/, ".js"));
const allowed = [
  "[Content_Types].xml",
  "extension.vsixmanifest",
  ...["package.json", "LICENSE.txt", "readme.md", "changelog.md", ...modules].map(
    (f) => "extension/" + f,
  ),
];
assert.deepEqual(entries.sort(), allowed.sort());
const read = (file) => execFileSync("unzip", ["-p", archive, "extension/" + file]);
const manifest = JSON.parse(read("package.json"));
assert.equal(manifest.license, "MIT");
assert.equal(manifest.version, require("../package.json").version);
assert.deepEqual(manifest.dependencies ?? {}, {});
assert.deepEqual(read("LICENSE.txt"), readFileSync("LICENSE"));
for (const module of modules) assert.deepEqual(read(module), readFileSync(module));
console.log("Verified package contents, compiled modules and license.");
