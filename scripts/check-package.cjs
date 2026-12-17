// Keep the packaged runtime on an explicit allowlist. This catches stale
// compiler output, credentials, fixtures and build tools in the VSIX.
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");

const archive = "openinline.vsix";
const schema = "assets/openinline.schema.json";
const icon = "assets/open-cursor.png";
const entries = execFileSync("unzip", ["-Z1", archive], { encoding: "utf8" }).trim().split(/\r?\n/);
const modules = readdirSync("src")
  .filter((f) => f.endsWith(".ts"))
  .map((f) => "out/" + f.replace(/\.ts$/, ".js"));
const allowed = [
  "[Content_Types].xml",
  "extension.vsixmanifest",
  ...["package.json", "LICENSE.txt", "readme.md", "changelog.md", icon, schema, ...modules].map(
    (f) => "extension/" + f,
  ),
];
assert.deepEqual(entries.sort(), allowed.sort());
const read = (file) => execFileSync("unzip", ["-p", archive, "extension/" + file]);
assert.deepEqual(read(schema), readFileSync(schema));
const manifest = JSON.parse(read("package.json"));
const xml = execFileSync("unzip", ["-p", archive, "extension.vsixmanifest"], { encoding: "utf8" });
assert.match(xml, /Microsoft\.VisualStudio\.Code\.PreRelease" Value="true"/);
assert.match(xml, /<Icon>extension\/assets\/open-cursor\.png<\/Icon>/);
assert.equal(manifest.preview, true);
assert.equal(manifest.name, "openinline");
assert.equal(manifest.publisher, "nick-rose-gh");
assert.match(xml, /<Identity\b[^>]*\bPublisher="nick-rose-gh"/);
assert.equal(manifest.icon, icon);
const png = read(icon);
assert.deepEqual(png, readFileSync(icon));
assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
assert.equal(png.readUInt32BE(16), png.readUInt32BE(20));
assert.ok(png.readUInt32BE(16) >= 128);
assert.equal(manifest.license, "MIT");
assert.equal(manifest.version, require("../package.json").version);
assert.ok(
  read("changelog.md")
    .toString()
    .includes("## " + manifest.version + " (preview)"),
);
const readme = read("readme.md").toString();
for (const match of readme.matchAll(/(?:srcset|src)="([^"]+)"/g))
  assert.match(match[1], /^https:\/\//);
for (const asset of [
  "openinline-light.png",
  "openinline-dark.png",
  "loglens-poster.png",
  "loglens.gif",
])
  assert.ok(readme.includes("/assets/" + asset), asset);
assert.ok(readme.includes("itemName=" + manifest.publisher + "." + manifest.name));
assert.ok(readme.includes(manifest.homepage + "performance/#watch-openinline-in-action"));
assert.ok(
  xml.includes(
    'Id="Microsoft.VisualStudio.Services.Links.Learn" Value="' + manifest.homepage + '"',
  ),
);
assert.deepEqual(manifest.dependencies ?? {}, {});
assert.deepEqual(read("LICENSE.txt"), readFileSync("LICENSE"));
for (const module of modules) assert.deepEqual(read(module), readFileSync(module));
console.log("Verified package contents, icon, compiled modules and license.");
