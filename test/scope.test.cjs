const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, mkdir, writeFile, symlink, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { anchors, permitted, relatedSource } = require("../out/scope");

test("resolve receiver and declared type even with a partial member", () => {
  const left = "func f(x *Invoice) int {\n\treturn x.Tot";
  assert.deepEqual(
    anchors(left).map((i) => left.slice(i).match(/^\w+/)[0]),
    ["x", "Invoice"],
  );
  assert.deepEqual(anchors("return a + "), []);
  const unicode = "func f(値 *Élément) {\n\treturn 値.N";
  assert.deepEqual(anchors(unicode), [unicode.lastIndexOf("値"), unicode.indexOf("Élément")]);
  assert.deepEqual(anchors("return 前Name"), []);
});
test("prefer the relevant type over unrelated code in a large file", () => {
  const type = "type Order struct {\n\tID int\n}";
  const src = "//...\n".repeat(400) + type + "\nfunc next() {}";
  assert.deepEqual(relatedSource("/x/order.go", src, 400), { name: "order.go", text: type });
});
test("file boundaries reject hidden, vendor, missing and aliased documents", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "go-scope-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "root");
  await mkdir(root);
  await writeFile(join(root, "ok.go"), "package x");
  await writeFile(join(dir, "other.go"), "package y");
  await symlink(join(dir, "other.go"), join(root, "alias.go"));
  assert.ok(await permitted(root, join(root, "ok.go")));
  for (const name of ["alias.go", "missing.go", "../other.go", ".private.go", "vendor/x.go"]) {
    assert.equal(await permitted(root, join(root, name)), false);
  }
});

test("Go selectors start at an identifier boundary and keep UTF-16 offsets", () => {
  const { receiverAtEnd } = require("../out/scope");
  const name = "a".repeat(32760);
  assert.deepEqual(anchors(name), []);
  assert.deepEqual(anchors("x. " + name), []);
  assert.equal(receiverAtEnd("123abc.field"), null);
  assert.equal(receiverAtEnd("a.b.変数_1.項")?.[1], "変数_1");
  assert.equal(receiverAtEnd("😀 x_1.")?.index, 3);
  assert.equal(receiverAtEnd(name + ".F")?.index, 0);
});
