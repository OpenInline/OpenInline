const { test } = require("node:test");
const assert = require("node:assert/strict");
const { segments } = require("../out/segments");

function parts(before, text, language = "go") {
  let offset = 0;
  return segments(language, before, text).map((end) => {
    const result = text.slice(offset, end);
    offset = end;
    return result;
  });
}

test("call segments include punctuation and preserve nested arguments and quoted commas", () => {
  assert.deepEqual(parts("strings.Has", 'Prefix(line, "ERROR ")'), [
    "Prefix(",
    "line, ",
    '"ERROR ")',
  ]);
  assert.deepEqual(parts("line := ", "strings.TrimSpace(scanner.Text())"), [
    "strings.TrimSpace(",
    "scanner.Text())",
  ]);
  assert.deepEqual(parts("", 'check(a, fn(x, y), "a, b", `b,c`, []int{2, 3})'), [
    "check(",
    "a, ",
    "fn(x, y), ",
    '"a, b", ',
    "`b,c`, ",
    "[]int{2, 3})",
  ]);
  assert.deepEqual(parts("check(", "x, read(k, v), z)"), ["x, ", "read(k, v), ", "z)"]);
  assert.deepEqual(parts("", 'parse("a, b")'), ['parse("a, b")']);
  assert.deepEqual(parts("a.", "Map(x).Filter(y).String()"), ["Map(x).", "Filter(y).", "String()"]);
});

test("an existing comment or quote keeps call-like text together", () => {
  const text = "load(first, second)";
  assert.deepEqual(parts("// See ", text), [text]);
  assert.deepEqual(parts("value := `", text), [text]);
  assert.deepEqual(parts("print('", text, "python"), [text]);
});

test("a multiline step includes indentation, and signatures stay together", () => {
  assert.deepEqual(parts("func main", "() {\n\tstart()\n\tend()\n}"), [
    "() {\n\t",
    "start()\n\t",
    "end()\n",
    "}",
  ]);
  assert.deepEqual(parts("func", " read(a, b int) error {"), [" read(a, b int) error {"]);
  assert.deepEqual(parts("if ", "ready(x, y) {\n    run()\n}"), [
    "ready(x, y) {\n    ",
    "run()\n",
    "}",
  ]);
});

test("hybrid steps keep short lines whole and split long calls at outer arguments", () => {
  const expected = [
    "total += value\n\t",
    "fmt.Fprintf(",
    "w, ",
    '"%s, %d\\n", ',
    "strings.Trim(name, prefix), ",
    "total)\n\t",
    "count := len(values)\n\t",
    'fmt.Println("Total:", ',
    "total)",
  ];
  assert.deepEqual(parts("\t", expected.join("")), expected);
});

test("a line boundary resets call depth and preserves the indentation of the next line", () => {
  const expected = [
    "first, ",
    "normalize(a, b), ",
    "last)\n    ",
    "send(x, y)\n    ",
    "source.Map(key).",
    "Filter(test).",
    "Collect()",
  ];
  for (const language of ["go", "java", "javascript", "typescript", "python", "rust"]) {
    assert.deepEqual(parts("write(", expected.join(""), language), expected, language);
  }
});

test("multiline segmentation ignores indented short calls, signatures and control flow", () => {
  const expected = [
    "func display(name string, score int) {\n\t",
    "if isVisible(name, score, opts) {\n        ",
    "print(name, score)\n    ",
    "}\n",
    "}",
  ];
  assert.deepEqual(parts("", expected.join("")), expected);
  const method = "public void print(String name, int score) {\n    ";
  assert.deepEqual(parts("", method + "return;", "java"), [method, "return;"]);
});

test("call-like text inside a multiline literal or comment never creates argument steps", () => {
  for (const [language, open, close] of [
    ["go", "/*", "*/"],
    ["rust", "/*", "*/"],
    ["python", '"""', '"""'],
    ["javascript", "`", "`"],
    ["go", "`", "`"],
  ]) {
    const expected = [
      open + "\n  ",
      "write(first, second, third)\n",
      close + "\n",
      "write(",
      "first, ",
      "second, ",
      "third)",
    ];
    assert.deepEqual(parts("", expected.join(""), language), expected, language);
  }
});

test("built-in languages group call arguments and only plain Markdown phrases", () => {
  const { segments } = require("../out/segments");
  for (const language of ["go", "java", "python", "javascript", "typescript", "rust"]) {
    assert.deepEqual(segments(language, "", "call(one, two)"), [5, 10, 14], language);
  }
  assert.deepEqual(segments("markdown", "", "First, then second."), [7, 19]);
  assert.deepEqual(segments("markdown", "", "See [list, detail](link)."), [25]);
});
