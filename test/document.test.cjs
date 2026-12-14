const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DocumentReader } = require("../out/document");
const { windowFor } = require("../out/fim");
const { maxFileBytes } = require("../out/scope");

function range(start, end = start) {
  return { start, end, with: range };
}

function fixture(source, languageId) {
  const reader = new DocumentReader();
  let full = 0;
  let scannedUnits = 0;
  const doc = {
    languageId,
    eol: 1,
    version: 1,
    lineCount: 1,
    lineAt: () => ({ range: range(0, source.length) }),
    offsetAt: (n) => n,
    positionAt: (offset) => ({
      offset,
      character: offset - source.lastIndexOf("\n", offset - 1) - 1,
    }),
    getText(r) {
      if (r) {
        const start = r.start.offset ?? r.start;
        const end = r.end.offset ?? r.end;
        scannedUnits += end - start;
        return source.slice(start, end);
      }
      scannedUnits += source.length;
      full++;
      return source;
    },
  };
  function edit(at, count, text, notify = true) {
    source = source.slice(0, at) + text + source.slice(at + count);
    doc.version++;
    if (notify) reader.changed(doc, [{ rangeOffset: at, rangeLength: count, text }]);
  }
  return {
    read: (a, b = a, prefix = 0, suffix = 0) => reader.read(doc, range(a, b), prefix, suffix),
    doc,
    edit,
    reader,
    scans: () => full,
    scanned: () => scannedUnits,
  };
}

test("bounded reads preserve every context preset, overrides and selected text ranges", () => {
  const src = "package p\r\n" + "// abc😀日本語\r\n".repeat(5400);
  const { read, scans } = fixture(src);
  for (let a = 0; a < src.length; a += 587) {
    const b = Math.min(src.length, a + 3);
    for (const preset of ["compact", "responsive", "balanced", "extended"]) {
      for (const [p, s] of [
        [0, 0],
        [32768, 16384],
        [7, 4],
      ]) {
        const view = read(a, b, p, s);
        const expected = { left: src.slice(0, a) + "name", right: src.slice(b) };
        assert.deepEqual(
          windowFor({ left: view.left + "name", right: view.right }, preset, p, s),
          windowFor(expected, preset, p, s),
        );
      }
    }
  }
  assert.equal(scans(), 0);
});

test("large-file byte accounting handles distant edits, split surrogate pairs and missed versions", () => {
  const a = maxFileBytes - 5;
  const { read, edit, scans } = fixture("a".repeat(a) + "😀");
  assert.ok(read(2));
  assert.equal(scans(), 1);
  edit(a + 1, 0, "x");
  assert.equal(read(2), undefined);
  edit(a + 1, 1, "");
  assert.ok(read(2));
  edit(1, 1, "日", false);
  assert.equal(read(2), undefined);
  assert.equal(fixture("a".repeat(maxFileBytes + 1)).read(3), undefined);
  assert.ok(fixture("a".repeat(maxFileBytes)).read(12));
});

test("the byte limit survives overwrites, repeated rejections and a return to the same file", () => {
  const file = fixture("a".repeat(maxFileBytes), "go");
  const cursor = maxFileBytes - 12;
  assert.ok(file.read(cursor));
  for (let i = 0; i < 20; i++) {
    file.edit(cursor, 1, "b");
    assert.ok(file.read(cursor + 1));
  }
  assert.equal(file.scans(), 1);

  file.edit(cursor, 1, "字");
  for (let i = 0; i < 10; i++) assert.equal(file.read(cursor), undefined);
  assert.equal(file.scans(), 2);
  file.edit(cursor, 1, "a");
  assert.ok(file.read(cursor));
  file.reader.reset();
  assert.ok(file.read(cursor));
  assert.equal(file.scans(), 3);
});

test("typed continuations can reuse a window but remote changes cannot", () => {
  const { read, edit, scans, doc, reader } = fixture("a".repeat(420000));
  const v = read(250000);
  edit(250000, 0, "foo");
  const same = read(250003);
  assert.equal(same.left, v.left + "foo");
  assert.equal(same.generation, v.generation);
  assert.equal(scans(), 1);
  edit(2, 1, "z");
  const different = read(250003);
  assert.equal(different.left, same.left);
  assert.notEqual(different.generation, same.generation);
  doc.version++;
  reader.changed(doc, []);
  assert.notEqual(read(250003).generation, different.generation);
});

test("a long identifier does not hide the operator used for responsive sizing", () => {
  const left = "return a + " + "b".repeat(15000);
  const view = fixture(left).read(left.length);
  assert.equal(view.left.length, 8192);
  assert.deepEqual(
    windowFor(view, "responsive", 0, 0, left),
    windowFor({ left, right: "" }, "responsive"),
  );
});

test("typing in a large file reuses the measured byte length and bounds every window", () => {
  const { read, edit, scans } = fixture("a".repeat(480 * 1024));
  const start = 300000;
  read(start);
  for (let i = 0; i < 512; i++) {
    edit(start + i, 0, "x");
    const view = read(start + i + 1);
    assert.ok(view.left.length <= 8192 + i + 1);
    assert.equal(view.right.length, 2049);
  }
  assert.equal(scans(), 1);
});

test("long Markdown fences stay local, follow edits and close across window boundaries", () => {
  const { snapshotFor } = require("../out/request");
  const { promptFor } = require("../out/fim");
  const { processMarkdown } = require("../out/markdown");
  const start = "private preface\r\n";
  const source = start + "~~~~sh\r\n" + "# sample\r\n".repeat(5000) + "git ";
  const file = fixture(source, "markdown");
  let cursor = source.length;
  function read() {
    const view = file.read(cursor);
    const snapshot = snapshotFor(view, {
      language: "markdown",
      uri: "a",
      folder: "b",
      version: file.doc.version,
    });
    const gap = windowFor(snapshot, "compact", 0, 0, undefined, "markdown");
    assert.ok(gap.left.length <= 2048);
    assert.ok(!promptFor(gap, "qwen", [], "a.md").includes("private preface"));
    return gap;
  }
  assert.equal(processMarkdown(read(), "add . && git status").text, "add . && git status");
  const firstScan = file.scanned();
  file.edit(cursor, 0, "a");
  cursor++;
  assert.equal(processMarkdown(read(), "dd . && git status").text, "dd . && git status");
  assert.ok(file.scanned() - firstScan < 10000);
  file.edit(start.length + 4, 2, "csv");
  cursor++;
  assert.equal(processMarkdown(read(), "1,2").text, "");
  for (const line of ["\n~~~\n", "\n```\n", "\n~~~~~\n"]) {
    file.edit(cursor, 0, line);
    cursor += line.length;
    assert.equal(
      processMarkdown(read(), "First. Second.").text,
      line.includes("~~~~~") ? "First." : "",
    );
  }
  assert.equal(windowFor(file.read(0), "compact", 0, 0, undefined, "markdown").markdownFence, null);
});

test("a large-file revisit after typing restores the read boundary and rechecks the text", async () => {
  const { Session } = require("../out/session");
  const { snapshotFor } = require("../out/request");
  for (const language of ["markdown", "go"]) {
    const source =
      "// padding\n".repeat(925) + " ".repeat(10) + "func f(v View) int {\n\treturn v.";
    const file = fixture(source + "\n}\n", language);
    const session = new Session();
    const signal = new AbortController().signal;
    file.read(source.length);
    file.edit(source.length, 0, "C");
    const cursor = source.length + 1;
    const key = JSON.stringify(["file", "folder", file.doc.version, language, "model", cursor]);
    function read() {
      const view = file.reader.read(
        file.doc,
        range(cursor),
        0,
        0,
        session.revisitPrefixLength(key),
      );
      return {
        ...snapshotFor(view, {
          language,
          uri: "file",
          folder: "folder",
          version: file.doc.version,
        }),
        revisitKey: key,
      };
    }
    const first = read();
    await session.suggest(first, signal, async () => "ount()");
    file.reader.reset();
    session.switchEditor();
    assert.notEqual(file.read(cursor).start, cursor - first.left.length);
    const back = read();
    assert.equal(back.left, first.left);
    assert.equal(session.matches({ ...back, left: "wrong" }), false);
    assert.equal(session.matches({ ...back, right: "wrong" }), false);
    assert.equal(session.revisitPrefixLength(key + "changed"), undefined);
    assert.equal(
      await session.suggest(back, signal, () => assert.fail("unexpected generation")),
      "ount()",
    );
    session.clear();
  }
});

test("an unbroken Markdown paragraph only needs a bounded read after typing", () => {
  const file = fixture("a".repeat(140000), "markdown");
  file.read(139000);
  file.edit(139000, 0, "b");
  const start = file.scanned();
  assert.equal(file.read(139001).markdownFence, null);
  assert.ok(file.scanned() - start < 10000);
});

test("a partial offer in a large file survives an intervening lookup at another cursor", async () => {
  const { Session } = require("../out/session");
  const { snapshotFor } = require("../out/request");

  for (const language of ["go", "markdown"]) {
    const original = "x".repeat(13000) + " return ";
    const file = fixture(original + "\n}", language);
    const session = new Session();
    const read = (offset) => {
      const version = file.doc.version;
      const length = session.resumePrefixLength(offset, version);
      const view = file.reader.read(file.doc, range(offset), 0, 0, length);
      return snapshotFor(view, { folder: "demo", uri: "file", language, version });
    };
    const ask = (snapshot, text) =>
      session.suggest(snapshot, new AbortController().signal, async () => text);

    const cursor = original.length;
    assert.equal(await ask(read(cursor), "example"), "example");
    file.edit(cursor, 0, "ex");
    const partial = read(cursor + 2);
    assert.equal(await ask(partial, "unexpected"), "ample");
    session.offered(partial, cursor + 2);
    session.move();

    assert.equal(await ask(read(0), "elsewhere"), "elsewhere");
    session.move();
    assert.equal(await ask(read(cursor + 2), "regenerated"), "ample");

    session.move();
    file.edit(0, 1, "y");
    assert.equal(await ask(read(cursor + 2), "regenerated"), "regenerated");
    assert.equal(file.scans(), 0);
    session.clear();
  }
});
