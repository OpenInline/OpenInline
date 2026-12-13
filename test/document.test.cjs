const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DocumentReader } = require("../out/document");
const { windowFor } = require("../out/fim");
const { maxFileBytes } = require("../out/scope");

function range(start, end = start) {
  return { start, end, with: range };
}
function fixture(source) {
  const reader = new DocumentReader();
  let full = 0;
  const doc = {
    eol: 1,
    version: 1,
    lineCount: 1,
    lineAt: () => ({ range: range(0, source.length) }),
    offsetAt: (n) => n,
    positionAt: (n) => n,
    getText(r) {
      if (r) return source.slice(r.start, r.end);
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
