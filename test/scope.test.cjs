const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, mkdir, writeFile, symlink, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { anchors, permitted, relatedSource, maxFileBytes } = require("../out/scope");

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
  await writeFile(join(root, ".private.go"), "package x");
  await mkdir(join(root, "vendor"));
  await writeFile(join(root, "vendor/x.go"), "package x");
  await symlink(join(root, "ok.go"), join(root, "local.go"));
  await symlink(join(dir, "other.go"), join(root, "alias.go"));
  assert.ok(await permitted(root, join(root, "ok.go")));
  for (const name of [
    "alias.go",
    "local.go",
    "missing.go",
    "../other.go",
    ".private.go",
    "vendor/x.go",
  ]) {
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

test("the on-disk size limit includes the boundary and rejects the next byte", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "go-scope-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "large.go");
  await writeFile(path, Buffer.alloc(maxFileBytes));
  assert.equal(await permitted(root, path), true);
  await writeFile(path, Buffer.alloc(maxFileBytes + 1));
  assert.equal(await permitted(root, path), false);
});

test("Go getter excerpts exclude bodies, comments, literals and other receivers", () => {
  const type = "type User struct { ID int }";
  const source = [
    type,
    "// padding\n".repeat(240),
    "/*",
    "func (User) Comment() int {",
    "*/",
    "var demo = `",
    "func (User) Example() int {",
    "`",
    "func (u User) private() int { return 1 }",
    "func (u User) Send(v int) int { return v }",
    "func (u UserID) Value() int { return 1 }",
    'func (u *User) Label() string { return "sensitive" }',
    "func (User) Groups() []Group { return nil }",
    "func (u User) Updated() time.Time { return time.Time{} }",
    "func (u User) Owner() *User { return nil }",
    'func (u User) Fifth() string { return "" }',
  ].join("\n");
  const expected = [
    type,
    "func (u *User) Label() string",
    "func (User) Groups() []Group",
    "func (u User) Updated() time.Time",
    "func (u User) Owner() *User",
  ].join("\n");
  assert.equal(relatedSource("u.go", source, 0, true).text, expected);
  assert.equal(relatedSource("u.go", source, 0).text, type);
  const large = "type User struct {\n\t// " + "ä".repeat(1516) + "\n}";
  assert.equal(relatedSource("u.go", large + "\nfunc (u User) Size() int {", 0, true).text, large);
  const small = type + "\nfunc (u User) Size() int { return u.ID }";
  assert.equal(relatedSource("u.go", small, 0, true).text, small);
});

test("expanded Go excerpts narrow method signatures only for a typed prefix", () => {
  const { selectorHint } = require("../out/goContext");
  const { receiverAtEnd } = require("../out/scope");
  const left = "func f(v Row){\n v.Recent()\n // v.Old()\n v.Fin";
  const hint = selectorHint(left, receiverAtEnd(left));
  const source = [
    "type Row struct { Client Reader }",
    "// filler\n".repeat(250),
    "type Reader interface { Read(p []byte) (int, error) }",
    "type Unused struct { Hidden string }",
    "/*\nfunc (r Row) FindFake() int {\n*/",
    "func (r Other) FindOther() int { return 42 }",
    ...["Old", "Second", "Third", "Fourth", "Recent", "Find"].map(
      (name) => "func (r *Row) " + name + "(id int) (string, error) { return secret, nil }",
    ),
    "func (r Row) private() int { return 42 }",
  ].join("\n");
  const snippet = relatedSource("row.go", source, 0, false, hint);
  assert.equal(snippet.text.split("\n")[1], "func (r *Row) Find(id int) (string, error)");
  assert.doesNotMatch(snippet.text, /Recent|Old|Second/);
  assert.match(snippet.text, /type Reader interface/);
  assert.doesNotMatch(snippet.text, /secret|Fake|Other|Fourth|Unused|private/);
  assert.equal((snippet.text.match(/func /g) || []).length, 1);

  const excerpt = (prefix) => {
    const input = left.slice(0, -3) + prefix;
    return relatedSource("row.go", source, 0, false, selectorHint(input, receiverAtEnd(input)))
      .text;
  };
  const bare = excerpt("");
  assert.match(bare, /\nfunc \(r \*Row\) Recent/);
  assert.match(bare, /Second\(/);
  assert.equal((bare.match(/func /g) || []).length, 4);
  assert.match(excerpt("F"), /Find.*\n.*Recent/);
  assert.doesNotMatch(excerpt("Unmatched"), /func /);
  assert.ok(Buffer.byteLength(snippet.text) <= 3072);
  assert.equal(relatedSource("row.go", source, 0).text, "type Row struct { Client Reader }");
});

test("Go enrichment skips qualified and nested types and stays within the UTF-8 budget", () => {
  const hint = { prefix: "", recent: new Map() };
  const base = "type Row struct { Name string; Remote pkg.Account; Nested Detail }";
  const text = [
    base,
    "// padding\n".repeat(240),
    "type Name struct { Unrelated int }",
    "type Account struct { WrongPackage int }",
    "type Detail struct { Config struct { Flag bool } }",
    "func (r Row) Fetch() ([]pkg.Account, error) { return nil, nil }",
  ].join("\n");
  const excerpt = relatedSource("row.go", text, 0, false, hint).text;
  assert.match(excerpt, /Fetch/);
  assert.doesNotMatch(excerpt, /Unrelated|WrongPackage|Flag|return/);
  const large = "type Row struct {\n\t// " + "字".repeat(1002) + "\n\tRemote Reader\n}";
  const source =
    large +
    "\ntype Reader interface { Read() error }\nfunc (r Row) Fetch() (Reader, error) { return nil, nil }";
  const result = relatedSource("row.go", source, 0, false, hint).text;
  assert.ok(Buffer.byteLength(result) <= 3072);
  assert.ok(result.startsWith(large));
});

test("Go matches keep competing names, prefer recent matches and respect the method limit", () => {
  const { selectorHint } = require("../out/goContext");
  const { receiverAtEnd } = require("../out/scope");
  const source = [
    "type Store struct { ID int }",
    "// filler\n".repeat(250),
    ...["Forget", "Find", "Filter", "Finish", "Fill", "Finance", "Final", "𐐀List", "𐐀Load"].map(
      (name) => "func (s Store) " + name + "() int { return 1 }",
    ),
  ].join("\n");
  const names = (prefix) => {
    const left = 's.Final()\ns.Forget()\n// s.Finance()\n_ = "s.Finance()"\ns.' + prefix;
    const hint = selectorHint(left, receiverAtEnd(left));
    const { text } = relatedSource("store.go", source, 0, false, hint);
    return Array.from(text.matchAll(/^func \(s Store\) (\S+)\(/gm), (m) => m[1]);
  };
  assert.deepEqual(names("Fi"), ["Final", "Find", "Filter", "Finish"]);
  assert.deepEqual(names("Fin"), ["Final", "Find", "Finish", "Finance"]);
  assert.deepEqual(names("Find"), ["Find"]);
  assert.deepEqual(names("fi"), []);
  assert.deepEqual(names("𐐀"), ["𐐀List", "𐐀Load", "Forget", "Final"]);
  assert.deepEqual(names("𐐀L"), ["𐐀List", "𐐀Load"]);
});

test("an exact Go method outranks recent and earlier longer names sharing its prefix", () => {
  const { selectorHint } = require("../out/goContext");
  const { receiverAtEnd } = require("../out/scope");
  const source = [
    "type Number struct { Value int }",
    "// filler\n".repeat(250),
    ...["SetPrec", "SetMode", "SetInt", "SetFloat", "SetRat", "Set"].map(
      (name) => "func (n *Number) " + name + "(v int) { n.Value = v }",
    ),
  ].join("\n");
  const left = "n.SetRat(1)\nn.Set";
  const hint = selectorHint(left, receiverAtEnd(left));
  const { text } = relatedSource("number.go", source, 0, false, hint);
  assert.deepEqual(text.split("\n").slice(1), [
    "func (n *Number) Set(v int)",
    "func (n *Number) SetRat(v int)",
    "func (n *Number) SetPrec(v int)",
    "func (n *Number) SetMode(v int)",
  ]);
});

test("a narrow Go byte budget prefers the type over a whole small file", () => {
  const type = "type Job struct { ID int }";
  const src = "package jobs\n" + type + '\nfunc (j Job) Name() string { return "demo" }';
  const bytes = Buffer.byteLength(type);
  assert.equal(relatedSource("job.go", src, 1, true, undefined, bytes).text, type);
  assert.equal(relatedSource("job.go", src, 1, false, undefined, bytes - 1), undefined);
});
