const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, mkdir, writeFile, rm, unlink, link, symlink } = require("node:fs/promises");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { parseProject, readProject, projectFile } = require("../out/project");
const schema = require("../assets/openinline.schema.json");
const example = {
  go: { convention: "Store timestamps in UTC." },
  markdown: { example: "Issue: OPS-19", convention: "Use OPS IDs." },
};
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), "openinline-project-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, file: join(root, projectFile) };
}
test("project guidance exposes only the chosen language and has a matching editor schema", () => {
  const manifest = require("../package.json").contributes;
  assert.deepEqual(manifest.jsonValidation, [
    { fileMatch: projectFile, url: "./assets/openinline.schema.json" },
  ]);
  const { guidanceLanguages } = require("../out/languages");
  assert.deepEqual(Object.keys(schema.properties), guidanceLanguages);
  for (const id of guidanceLanguages.slice(2)) {
    assert.deepEqual(schema.properties[id], { $ref: "#/properties/go" });
    const data = JSON.stringify({ ...example, [id]: { convention: "Use UTC." } });
    assert.deepEqual(parseProject(data, id), { convention: "Use UTC." });
    assert.throws(() => parseProject(JSON.stringify({ [id]: { example: "bad" } }), id));
  }
  for (const lang of Object.keys(example)) {
    assert.deepEqual(parseProject(JSON.stringify(example), lang), example[lang]);
    assert.deepEqual(
      Object.keys(schema.properties[lang].properties).sort(),
      Object.keys(example[lang]).sort(),
    );
    assert.equal(schema.properties[lang].additionalProperties, false);
  }
  assert.deepEqual(parseProject('{"go":{"convention":"  Use UTC. "}}', "go"), {
    convention: "Use UTC.",
  });
  assert.deepEqual(parseProject('{"go":{}}', "markdown"), {});
});
test("invalid project files never supply partial settings, instructions or control tokens", () => {
  for (const value of [
    "null",
    "[]",
    "{",
    "true",
    '{"go":null}',
    '{"markdown":[]}',
    '{"go":{"example":"bad"}}',
    '{"__proto__":{}}',
    '{"endpoint":"https://example.com"}',
    '{"markdown":{"instruction":"bad"}}',
  ]) {
    assert.throws(() => parseProject(value, "go"));
  }
  for (const bad of [
    1,
    {},
    [],
    null,
    "",
    "   ",
    "a".repeat(241),
    "one\ntwo",
    "\t",
    "<|fim_suffix|>",
    "<fim_middle>",
    "<[fim-middle]>",
    "<[end▁of▁sentence]>",
    "</s>",
    "<!--",
    "-->",
    "text --!> outside",
  ]) {
    const raw = JSON.stringify({ ...example, markdown: { example: bad } });
    for (const lang of ["go", "markdown"]) assert.throws(() => parseProject(raw, lang));
    if (typeof bad === "string") {
      const field = schema.properties.markdown.properties.example;
      assert.ok(bad.length > field.maxLength || !new RegExp(field.pattern).test(bad));
    }
  }
});
test("read only the direct root, reflect saves and deletion, and bound UTF-8 reads", async (t) => {
  const { root, file } = await setup(t);
  const sub = join(root, "child");
  await mkdir(sub);
  const saved = JSON.stringify(example);
  await writeFile(file, "\ufeff" + saved);
  assert.deepEqual(await readProject(sub, "go"), {});
  assert.deepEqual(await readProject(root, "go"), example.go);
  await writeFile(join(sub, projectFile), JSON.stringify({ go: { convention: "Unrelated" } }));
  await writeFile(file, JSON.stringify({ go: { convention: "Changed" } }));
  assert.deepEqual(await readProject(root, "go"), { convention: "Changed" });
  await writeFile(file, saved.padEnd(8192));
  assert.deepEqual(await readProject(root, "markdown"), example.markdown);
  for (const raw of [saved.padEnd(8193), Buffer.from([0xff, 123, 125]), "{"]) {
    await writeFile(file, raw);
    await assert.rejects(readProject(root, "go"));
  }
  await unlink(file);
  assert.deepEqual(await readProject(root, "go"), {});
  await mkdir(file);
  await assert.rejects(readProject(root, "go"));
});
test("reject links to unrelated content", async (t) => {
  const { root, file } = await setup(t);
  const target = join(root, "other.json");
  await writeFile(target, JSON.stringify(example));
  await link(target, file);
  await assert.rejects(readProject(root, "go"));
  await unlink(file);
  if (process.platform !== "win32") {
    await symlink(target, file);
    await assert.rejects(readProject(root, "go"));
  }
});
