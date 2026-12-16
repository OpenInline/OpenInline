const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./load-module.cjs");

function fixture() {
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
  const host = { permitted: true, calls: 0, extractions: 0, provide: () => [location] };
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
  const scope = require("../out/scope");
  const { ContextIndex } = load("context", {
    vscode: vs,
    "./scope": {
      ...scope,
      permitted: async () => host.permitted,
      relatedSource(...args) {
        host.extractions++;
        return scope.relatedSource(...args);
      },
    },
  });
  const index = new ContextIndex();
  const counts = { lookupHits: 0, lookupTimeouts: 0 };
  const ask = (extra = "", budget = 150, goMethodSignatures = false, goRelatedTypes = false) =>
    index.gather(
      doc,
      folder,
      doc.getText() + extra,
      doc.getText().length + extra.length,
      {
        exclude: [],
        relatedContextBytes: 6144,
        lookupMs: budget,
        goMethodSignatures,
        goRelatedTypes,
      },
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

test("visible and definition paths share only this request's source, even on location hits", async (t) => {
  const { doc, target, index, host, counts, vs } = fixture();
  vs.window.visibleTextEditors.push({ document: target });
  const folder = vs.workspace.getWorkspaceFolder(doc.uri);
  const left = doc.getText();
  const ask = () =>
    index.gather(
      doc,
      folder,
      left,
      left.length,
      { exclude: [], lookupMs: 150, relatedContextBytes: 6144, goMethodSignatures: false },
      counts,
    );
  const active = t.mock.method(doc, "getText");
  const sibling = t.mock.method(target, "getText");

  assert.match((await ask())[0].text, /Field int/);
  assert.equal(sibling.mock.callCount(), 1);
  assert.equal(host.extractions, 1);

  target.version++;
  sibling.mock.mockImplementation(() => "package demo\ntype Row struct { Name string }");
  assert.match((await ask())[0].text, /Name string/);
  assert.equal(counts.lookupHits, 1);
  assert.equal(host.calls, 4);
  assert.equal(active.mock.callCount(), 0);
  assert.equal(sibling.mock.callCount(), 2);
  assert.equal(host.extractions, 2);

  host.permitted = false;
  assert.deepEqual(await ask(), []);
  assert.equal(sibling.mock.callCount(), 2);
  assert.equal(host.extractions, 2);
});

test("a slow provider leaves time for one read of a large visible sibling", async (t) => {
  const { vs, host, target, ask, counts } = fixture();
  vs.window.visibleTextEditors.push({ document: target });
  host.provide = () => new Promise(() => {});
  const text = target.getText() + "\n" + "// padding\n".repeat(46000);
  target.offsetAt = () => text.length;
  const sibling = t.mock.method(target, "getText", () => text);

  const snippets = await ask("", 100);
  assert.deepEqual(snippets, [{ name: "types.go", text: "type Row struct { Field int }" }]);
  assert.equal(sibling.mock.callCount(), 1);
  assert.equal(counts.lookupTimeouts, 1);
});

test("the lookup deadline includes synchronous reads and stops the next candidate", async (t) => {
  const { vs, target, ask, counts } = fixture();
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const first = {
    ...target,
    fileName: "/mock/first.go",
    uri: { scheme: "file", fsPath: "/mock/first.go", toString: () => "/mock/first.go" },
    getText() {
      now += 25;
      return "package other";
    },
  };
  vs.window.visibleTextEditors.push({ document: first }, { document: target });
  const sibling = t.mock.method(target, "getText");

  assert.deepEqual(await ask("", 20), []);
  assert.equal(counts.lookupTimeouts, 1);
  assert.equal(sibling.mock.callCount(), 0);
});

test("a visible snapshot changed while waiting for the provider is discarded", async () => {
  const { vs, host, target, ask, location } = fixture();
  vs.window.visibleTextEditors.push({ document: target });
  const links = Promise.withResolvers();
  host.provide = () => links.promise;

  const pending = ask();
  await new Promise((resolve) => setImmediate(resolve));
  target.version++;
  links.resolve([location]);
  assert.deepEqual(await pending, []);
});

test("visible Go context compares full Unicode package and type names", async () => {
  const { host, vs, doc, target, ask } = fixture();
  host.provide = () => [];
  vs.window.visibleTextEditors.push({ document: target });
  doc.getText = () => "package data北\nfunc f(値 *Row東) { 値.";

  target.getText = () => "package data南\ntype Row東 struct{}";
  assert.deepEqual(await ask(), []);
  target.getText = () => "package data北\ntype Row西 struct{}";
  assert.deepEqual(await ask(), []);
  target.getText = () => "package data北\ntype Row東 struct{}";
  assert.deepEqual(await ask(), [{ name: "types.go", text: target.getText() }]);
});

test("definition targets excluded by a glob are never opened, even on a location hit", async (t) => {
  const { vs, ask, counts } = fixture();
  const open = t.mock.method(vs.workspace, "openTextDocument");
  vs.workspace.getConfiguration = () => ({ get: () => ({ "**/types.go": true }) });
  vs.RelativePattern = class {};
  vs.languages = { match: (_, file) => Number(file.uri.fsPath.endsWith("/types.go")) };

  assert.deepEqual(await ask(), []);
  assert.deepEqual(await ask(), []);
  assert.equal(counts.lookupHits, 1);
  assert.equal(open.mock.callCount(), 0);
});

test("visible files obey exclusions and exact UTF-8 limits before supplying context", async (t) => {
  const { vs, target, ask } = fixture();
  vs.window.visibleTextEditors.push({ document: target });
  const large = target.getText() + "\n//" + "漢".repeat(180000);
  const sibling = t.mock.method(target, "getText", () => large);
  target.offsetAt = () => large.length;
  assert.deepEqual(await ask(), []);
  assert.equal(sibling.mock.callCount(), 1);

  vs.workspace.getConfiguration = () => ({ get: () => ({ "*.go": true }) });
  vs.RelativePattern = class {};
  vs.languages = { match: () => 1 };
  assert.deepEqual(await ask(), []);
  assert.equal(sibling.mock.callCount(), 1);
});

test("expired locations are looked up again even when the document has not changed", async (t) => {
  const { host, ask } = fixture();
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  assert.equal((await ask()).length, 1);
  host.provide = () => [];
  now += 14_999;
  assert.equal((await ask()).length, 1);
  now++;
  assert.deepEqual(await ask(), []);
});

test("Go getter context follows selector, opt-in and permission checks on the same sibling", async (t) => {
  const { ask, host, target, vs, index } = fixture();
  const type = "type Row struct { Field int }";
  const signature = "func (r *Row) Count() int";
  const source = [
    "package demo",
    type,
    "// filler\n".repeat(240),
    signature + " { return r.Field }",
  ].join("\n");
  t.mock.method(target, "getText", () => source);
  assert.equal((await ask())[0].text, type);
  assert.equal((await ask("Co", 150, true))[0].text, type + "\n" + signature);
  assert.equal((await ask("Count() + Row", 150, true))[0].text, type);
  host.permitted = false;
  assert.deepEqual(await ask("", 150, true), []);
  host.permitted = true;
  host.provide = () => [];
  index.clear();
  vs.window.visibleTextEditors.push({ document: target });
  assert.equal((await ask("Sum", 150, true))[0].text, type + "\n" + signature);
});

test("expanded selectors rerank on location hits and recheck the same file before reuse", async (t) => {
  const { ask, host, target, counts } = fixture();
  const source = [
    "package demo",
    "type Row struct { Source Reader }",
    "// pad\n".repeat(400),
    "type Reader interface { Read() error }",
    ...["Alpha", "Beta", "Gamma", "Delta", "Find"].map(
      (name) => "func (r Row) " + name + "(id int) error { return nil }",
    ),
  ].join("\n");
  t.mock.method(target, "getText", () => source);
  const plain = (await ask("", 150, false, true))[0].text;
  assert.doesNotMatch(plain, /Find/);
  const typed = (await ask("Fi", 150, false, true))[0].text;
  assert.match(typed, /Find\(id int\) error/);
  assert.match(typed, /type Reader interface/);
  assert.doesNotMatch(typed, /Alpha|Beta|Gamma|Delta/);
  assert.equal(counts.lookupHits, 1);
  assert.doesNotMatch((await ask("Fi"))[0].text, /Find|interface/);
  host.permitted = false;
  assert.deepEqual(await ask("Fi", 150, false, true), []);
});

test("additional lookup rechecks the target, never falls back to unrelated visible files and caps combined bytes", async () => {
  const { doc, index, host, vs, counts } = fixture();
  doc.languageId = "java";
  const folder = vs.workspace.getWorkspaceFolder(doc.uri);
  const measured = [];
  const ask = (budget = 1024, prefix = "item.ge") =>
    index.gather(
      doc,
      folder,
      prefix,
      prefix.length,
      { exclude: [], lookupMs: 150, relatedContextBytes: budget },
      counts,
      (ms, found) => measured.push({ ms, found }),
    );
  const files = ["Item", "Parent"].map((name) => {
    const path = "/mock/" + name + ".java";
    return {
      ...doc,
      fileName: path,
      uri: { scheme: "file", fsPath: path, toString: () => path },
      getText: () => "class " + name + " {\n    String getName() { return hidden; }\n}",
    };
  });
  vs.workspace.openTextDocument = async (uri) => files.find((x) => x.uri === uri);
  vs.window.visibleTextEditors = files.map((document) => ({ document }));
  host.provide = () => files.map(({ uri }) => ({ uri, range: { start: { line: 0 } } }));
  assert.deepEqual(await ask(0), []);
  assert.deepEqual(await ask(1024, "// item."), []);
  assert.equal(host.calls, 0);
  assert.equal(measured.length, 0);
  const all = await ask();
  assert.deepEqual(
    all.map((x) => x.name),
    ["Item.java", "Parent.java"],
  );
  assert.deepEqual(await ask(Buffer.byteLength(all[0].text)), [all[0]]);
  assert.equal(counts.lookupHits, 1);
  files[0].languageId = "python";
  assert.deepEqual(await ask(), [all[1]]);
  host.permitted = false;
  assert.deepEqual(await ask(), []);
  host.permitted = true;
  index.clear();
  host.provide = () => [];
  assert.deepEqual(await ask(), []);
  assert.deepEqual(
    measured.map((x) => x.found),
    [true, true, true, false, false],
  );
  assert.ok(measured.every((x) => x.ms >= 0));
});

test("provider timeouts and closed documents cannot supply late Java context", async () => {
  const { doc, index, host, counts, vs } = fixture();
  doc.languageId = "java";
  const folder = vs.workspace.getWorkspaceFolder(doc.uri);
  const observations = [];
  const ask = () =>
    index.gather(
      doc,
      folder,
      "x.",
      2,
      { lookupMs: 10, relatedContextBytes: 256, exclude: [] },
      counts,
      (_ms, found) => observations.push(found),
    );
  host.provide = () => new Promise(() => {});
  assert.deepEqual(await ask(), []);
  assert.equal(counts.lookupTimeouts, 1);
  assert.deepEqual(observations, [false]);
  index.clear();
  host.provide = () => {
    doc.isClosed = true;
    return [];
  };
  assert.deepEqual(await ask(), []);
  assert.deepEqual(observations, [false, false]);
});
