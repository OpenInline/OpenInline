const { test } = require("node:test");
const assert = require("node:assert/strict");
const { promptFor, finish, braceDepth, boundary, windowFor } = require("../out/fim");

test("FIM preserves an empty suffix and keeps declarations outside the active file", () => {
  const gap = { left: "return v.", right: "" };
  assert.equal(
    promptFor(gap, "qwen", [], "a.go"),
    "<|fim_prefix|>return v.<|fim_suffix|><|fim_middle|>",
  );
  assert.match(
    promptFor(gap, "qwen", [{ name: "t.go", text: "type X int" }], "a.go"),
    /^<\|file_sep\|>t.go\ntype X int\n<\|file_sep\|>a.go/,
  );
  assert.match(promptFor(gap, "starcoder", [], "a.go"), /<fim_suffix><fim_middle>$/);
});
test("bounded windows preserve code points", () => {
  const gap = windowFor(
    { left: "🌱" + "a".repeat(4095), right: "b".repeat(1023) + "🌱" },
    "balanced",
  );
  assert.equal(gap.left, "a".repeat(4095));
  assert.equal(gap.right, "b".repeat(1023));
});
test("avoids repeated indentation, suffixes, stop tokens and duplicate closing braces", () => {
  const gap = { left: "func f() {\n\t", right: "\n}\n" };
  assert.equal(finish(gap, "\treturn 2\n}\n"), "return 2");
  assert.equal(finish(gap, "\tif x {\n\t\treturn\n\t}"), "if x {\n\t\treturn\n\t}");
  assert.equal(finish({ left: "len(", right: ")\n" }, "items)<|endoftext|>"), "items");
  assert.equal(finish({ left: "len(", right: ")\n" }, "list()"), "list()");
  assert.equal(finish({ left: "", right: "" }, "\treturn a + b\n}"), "\treturn a + b\n}");
});
test("stop before Seed-Coder FIM and sentence markers", () => {
  const gap = { left: "return ", right: "" };
  for (const marker of [
    "<[fim-prefix]>",
    "<[fim-suffix]>",
    "<[fim-middle]>",
    "<[end▁of▁sentence]>",
  ]) {
    assert.equal(finish(gap, "value" + marker + "extra"), "value");
    assert.equal(boundary(gap, "value" + marker), true);
  }
});

test("ignore non-code braces and allow the final brace at EOF", () => {
  const gap = { left: "func f() int {\n\treturn a +", right: "" };
  assert.equal(braceDepth('/* } */ { "\\"}" // }\n \x60}\x60 \x27}\x27'), 1);
  assert.equal(boundary(gap, " b"), false);
  assert.equal(boundary(gap, " b\n}"), true);
  assert.equal(finish(gap, " b\n}"), " b\n}");
});

test("nested delimiters and similarly named lines belong to the suggestion", () => {
  const gap = { left: "return join(", right: ")\n" };
  assert.equal(finish(gap, "first, other(nested())"), "first, other(nested())");
  assert.equal(finish(gap, "first, other(nested()))"), "first, other(nested())");
  assert.equal(finish({ left: "x[", right: "]" }, "a[i]"), "a[i]");
  assert.equal(
    finish({ left: "", right: "\nreturn foo\n" }, "x\nreturn foobar"),
    "x\nreturn foobar",
  );
});
test("stop before an unrelated generated function", () => {
  const gap = { left: "func f(){\n", right: "\n}\n" };
  const output = "\treturn\n}\n\nfunc g()";
  assert.equal(boundary(gap, output), true);
  assert.equal(finish(gap, output), "\treturn");
});

test("responsive preset keeps the suffix budget while shortening the prefix", () => {
  const text = "x".repeat(5000);
  const result = windowFor({ left: text + " + ", right: text }, "responsive");
  assert.equal(windowFor({ left: text + "\n  ret", right: "" }, "responsive").left.length, 4096);
  assert.equal(result.left.length, 3072);
  assert.equal(result.right.length, 1024);
});
test("restore a stripped space after a spaced binary operator without altering unary expressions", () => {
  const suggest = (left, text) => finish({ left, right: "\n}" }, text);
  assert.equal(suggest("return a +", "b"), " b");
  assert.equal(suggest("return a +", " b"), " b");
  assert.equal(suggest("return a+", "b"), "b");
  assert.equal(suggest("return -", "n"), "n");
  assert.equal(suggest("return f(x,", "n"), " n");
  assert.equal(suggest('return "a +', "n"), "n");
  assert.equal(suggest("// a +", "n"), "n");
  assert.equal(suggest("return a +", "\nb"), "\nb");
});
