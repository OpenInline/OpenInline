const { test } = require("node:test");
const assert = require("node:assert/strict");
const check = require("./check-stream.cjs");
const java = require("../benchmarks/languages/java-stopping.json");
const scripts = require("../benchmarks/languages/stopping.json");

for (const { lang = "java", id, source, answer, extra } of [...java, ...scripts]) {
  test(lang + " stopping across stream boundaries: " + id, () => {
    const [left, right] = source.split("<gap>");
    assert.ok(left.trim() || right.trim(), "A live FIM prompt needs context");
    check(lang === "nodejs" ? "javascript" : lang, left, right, answer + extra, answer);
  });
}

test("Python keeps nested suites, continuations and partially streamed branches", () => {
  for (const body of [
    "if enabled:  # ready\n        run()\n    elif other:\n        retry()\n    else:\n        reset()",
    "try:\n        run()\n    except ValueError:\n        retry()\n    finally:\n        close()",
    "if ready:\n        save(\n            value,\n    )",
    "if ready:\n        result = '''a\nelse:\n# b\n'''\n        use(result)",
  ]) {
    check("python", "    ", "", body + "\n    other()", body);
  }

  for (const expr of [
    "(\n        a  # )\n        + b\n    )",
    "a + \\\n        b",
    '"""first\nsecond"""',
  ]) {
    check("python", "    return ", "", expr + "\ndef extra(): pass", expr);
  }
});

test("script callbacks keep additional arguments, chains and nested closing syntax", () => {
  for (const lang of ["javascript", "typescript"]) {
    const body = "(a, b) => {\n    return a + b;\n  }";
    check(lang, "xs.reduce(", ");", body + ", 0);", body + ", 0");
    check(lang, "wrap(", ");", "xs.map(" + body + "));", "xs.map(" + body + ")");
    const chain = "items.map(x => {\n    return x;\n  })\n  .join(',');";
    check(lang, "  return ", "", chain, chain);
    check(lang, "  return ", "", "items\n    .filter(ready)", "items\n    .filter(ready)");
    check(
      lang,
      "  return ",
      "",
      "items // wait;\n    .filter(ready)",
      "items // wait;\n    .filter(ready)",
    );
    check(lang, "xs.reduce(", ");", body, "(a, b) => {", "singleLine");
  }
  const fn = "function build(): { id: string } {\n  return { id: 'x' };\n}";
  check("typescript", "", "", fn + "\nother();", fn);
});

test("explicit multiline keeps following statements in scripts", () => {
  for (const { lang, source, answer, extra } of scripts) {
    const [left, right] = source.split("<gap>");
    if (right.trim() && !right.startsWith("\n")) continue;
    check(
      lang === "nodejs" ? "javascript" : lang,
      left,
      right,
      answer + extra,
      answer + extra,
      "multiline",
    );
  }
});

test("a line inside a Python string can look like a return statement", () => {
  const body = 'the message\n    with details\n    """';
  check("python", 'example = """\n    return ', "", body, body);
  check("python", "    return ", "", "n * 2\nextra()", "n * 2", "adaptive");
});

test("script returns wait for the outer semicolon, including through a nested callback", () => {
  const chain = "items.map(x => {\n    return x;\n  }).join(';');";
  check("javascript", "  return ", "", chain + "\nother();", chain);
  const declaration = "function run() {\n    work();\n}";
  check("javascript", "", "", declaration + "\n// Next task", declaration);
  const multiple = "const x = 1;\nfoo(() => {\n  log(x);\n});\nbar();";
  check("javascript", "", "", multiple, multiple);
});
