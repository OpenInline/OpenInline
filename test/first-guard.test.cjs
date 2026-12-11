const { test } = require("node:test");
const assert = require("node:assert/strict");
const { firstGoGuard, finish } = require("../out/fim");
const gap = { left: "func at() {\n\t", right: "\n\twork()\n}" };

test("first Go guard is an exact prefix, including comments, literals and indentation", () => {
  for (const guard of [
    "if pos < 0 {\n\t\treturn -1\n\t}",
    "// Negative indices precede the buffer.\n\tif pos < 0 { return -1 }",
    '/* Neither { nor } is a delimiter here. */\n\tif label == "}" {\n\t\treturn item{tag: `}`}\n\t} // keep this note',
    "if _, ok := table[key]; !ok {\n\t\t// A } in a comment.\n\t\tcontinue\n\t}",
    "if r == '}' { break }",
  ]) {
    for (const eol of ["\n", "\r\n"]) {
      const prefix = guard.replaceAll("\n", eol);
      for (const tail of ["if pos >= size { return -2 }", "// Next\n\tadvance()"])
        assert.equal(firstGoGuard(gap, prefix + eol + "\t" + tail), prefix);
    }
  }
  assert.equal(
    firstGoGuard({ ...gap, left: gap.left + "if pos" }, " < 0 { return -1 }\n\tmore()"),
    " < 0 { return -1 }",
  );
});
test("a shared suffix comment leaves both the full and first-guard choices available", () => {
  const comment = "// Check bounds.\n\t";
  const first = comment + "if pos < 0 {\n\t\treturn -1\n\t}";
  const both = first + "\n\tif pos >= size {\n\t\treturn -2\n\t}";
  const current = { ...gap, right: "\n\t" + comment + "if length < 0 {\n\t\treturn -3\n\t}\n}" };
  const suggestion = finish(current, both);
  assert.equal(suggestion, both);
  assert.equal(firstGoGuard(current, suggestion), first);
});

test("ambiguous or incomplete guards and offers with no shorter edit have no alternative", () => {
  for (const text of [
    "if pos < 0 { return -1 }",
    "if pos < 0 { return -1 }\n// only a comment",
    "if pos < 0 {\nreturn -1",
    "if cond { return true } else { return false }\nnext()",
    "if cond { return true } /* reason */ else { return false }\nnext()",
    "if cond { return true }\n// reason\nelse { return false }",
    "if cond { work() }\nnext()",
    "if ready {\nif err != nil { return err }\n}\nnext()",
    "defer cleanup()\nif invalid { return }\nnext()",
    "if maps[Key{N:2}] { return }\nnext()",
    "if f := func() int { return 1 }\nf() > 0 { return -1 }\nnext()",
    "if条件 { return 1 }\nnext()",
    "if ready { return値() }\nnext()",
  ])
    assert.equal(firstGoGuard(gap, text), undefined, text);
  const valid = "if bad { return }\nnext()";
  assert.equal(firstGoGuard({ ...gap, right: "alreadyHere()" }, valid), undefined);
  for (const left of ["var doc = `\n\t", "/* sample\n\t"]) {
    assert.equal(firstGoGuard({ ...gap, left }, valid), undefined);
  }
  assert.equal(firstGoGuard({ ...gap, left: "x := " }, valid), undefined);
});
