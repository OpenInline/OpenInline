const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInThisContext } = require("node:vm");
const { createRequire } = require("node:module");

function fixture() {
  const file = require.resolve("../out/context"),
    local = createRequire(file);
  const folder = { uri: { fsPath: "/mock" } };
  function document(name, source) {
    const fileName = "/mock/" + name;
    return {
      fileName,
      languageId: "go",
      version: 1,
      uri: { scheme: "file", fsPath: fileName, toString: () => fileName },
      getText: () => source,
      lineCount: source.split("\n").length,
      offsetAt: () => source.length,
      positionAt: () => ({ line: 1 }),
      lineAt: (i) => ({ text: source.split("\n")[i], range: { end: {} } }),
    };
  }
  const doc = document("f.go", "package demo\nfunc f(v Row) { v.");
  const target = document("types.go", "package demo\ntype Row struct { Field int }");
  const location = { uri: target.uri, range: { start: { line: 1 } } };
  const host = { permitted: true, calls: 0, provide: () => [location] };
  const vs = {
    commands: {
      executeCommand() {
        host.calls++;
        return host.provide();
      },
    },
    workspace: {
      getConfiguration: () => ({ get: () => ({}) }),
      getWorkspaceFolder: () => folder,
      openTextDocument: async () => target,
    },
    window: { visibleTextEditors: [] },
  };
  const exports = {};
  runInThisContext("(function(exports,require){" + readFileSync(file, "utf8") + "\n})")(
    exports,
    (id) =>
      id === "vscode"
        ? vs
        : id === "./scope"
          ? { ...local(id), permitted: async () => host.permitted }
          : local(id),
  );
  const index = new exports.ContextIndex();
  const counts = { lookupHits: 0, lookupTimeouts: 0 };
  const ask = (extra = "", budget = 150) =>
    index.gather(
      doc,
      folder,
      doc.getText() + extra,
      doc.getText().length + extra.length,
      [],
      budget,
      counts,
    );
  return { host, doc, target, index, ask, counts, vs, location };
}
test("concurrent definition lookups coalesce, recheck permission and invalidate on receiver edits", async () => {
  const { host, doc, index, ask, counts } = fixture();
  const [one, two] = await Promise.all([ask(), ask()]);
  assert.equal(one.length, 1);
  assert.deepEqual(one, two);
  assert.equal(host.calls, 4);
  doc.version++;
  const edit = {
    rangeOffset: doc.getText().length,
    rangeLength: 0,
    text: "F",
    range: { isSingleLine: true, start: { line: 1, character: doc.lineAt(1).text.length } },
  };
  index.changed(doc, [edit]);
  assert.equal((await ask("F")).length, 1);
  assert.equal(counts.lookupHits, 1);
  host.permitted = false;
  assert.deepEqual(await ask("F"), []);
  index.changed(doc, [{ ...edit, text: "." }]);
  await ask();
  assert.equal(host.calls, 8);
});
test("stalled providers fall back to visible files and recover after a cooldown", async (t) => {
  const { host, vs, index, target, ask, counts, location } = fixture();
  let now = 5000;
  t.mock.method(Date, "now", () => now);
  vs.window.visibleTextEditors.push({ document: target });
  host.provide = () => new Promise(() => {});
  for (let i = 0; i < 4; i++) {
    index.clear();
    assert.equal((await ask("", 10)).length, 1);
  }
  assert.equal(counts.lookupTimeouts, 3);
  assert.equal(host.calls, 12);
  vs.window.visibleTextEditors = [];
  now += 5100;
  host.provide = () => [location];
  assert.equal((await ask()).length, 1);
  assert.equal(host.calls, 16);
  index.clear();
  assert.equal((await ask()).length, 1);
  assert.equal(host.calls, 20);
});
test("late results cannot populate an invalidated index", async () => {
  const { host, index, ask, location } = fixture();
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  host.provide = () => pending;
  const first = ask();
  index.clear();
  release([location]);
  assert.deepEqual(await first, []);
  host.provide = () => [];
  assert.deepEqual(await ask(), []);
  assert.equal(host.calls, 8);
});

test("member corrections keep receiver lookups but never delete past the known name", async () => {
  const { host, doc, index, ask, counts, target } = fixture();
  const pos = doc.lineAt(1).text.length;
  const edit = (text, rangeLength) => {
    doc.version++;
    index.changed(doc, [
      {
        rangeOffset: doc.getText().length,
        rangeLength,
        text,
        range: { start: { line: 1, character: pos } },
      },
    ]);
  };
  await ask("F");
  edit("N", 1);
  target.getText = () => "package demo\ntype Row struct { Name string }";
  assert.match((await ask("N"))[0].text, /Name string/);
  edit("", 1);
  await ask();
  assert.equal(counts.lookupHits, 2);
  assert.equal(host.calls, 4);
  edit("", 1);
  await ask();
  assert.equal(host.calls, 8);
});

test("a lookup anchored to an uppercase member is invalidated on rename", async () => {
  const { host, doc, index, ask } = fixture();
  doc.getText = () => "package demo\nfunc f() { v.";
  doc.lineAt = () => ({ text: "func f() { v." });
  await ask("Foo");
  doc.version++;
  index.changed(doc, [
    {
      rangeOffset: doc.getText().length,
      rangeLength: 3,
      text: "Bar",
      range: { start: { line: 1, character: doc.lineAt(1).text.length } },
    },
  ]);
  await ask("Bar");
  assert.equal(host.calls, 8);
});

test("definition and visible fallback skip oversized unsaved buffers before copying them", async () => {
  const { vs, target, ask } = fixture();
  vs.window.visibleTextEditors.push({ document: target });
  target.offsetAt = () => 512 * 1024 + 1;
  let reads = 0;
  target.getText = () => {
    reads++;
    return "package demo\ntype Row struct{}";
  };
  assert.deepEqual(await ask(), []);
  assert.equal(reads, 0);
});
