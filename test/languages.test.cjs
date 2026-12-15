const { test } = require("node:test");
const assert = require("node:assert/strict");
const { processCompletion } = require("../out/completion");
const { rulesFor, languageIds, languageSupportIssue } = require("../out/languages");
const { inside } = require("../out/scope");
const { join, resolve } = require("node:path");
const enabled = { additionalLanguages: true, genericLanguages: ["rust", "ruby"] };
const complete = (rule, left, right, raw, mode = "auto") =>
  processCompletion({ left, right }, raw, mode, rule);

test("additional languages are opt-in, literal, and keep Go rules", () => {
  const off = { ...enabled, additionalLanguages: false };
  assert.deepEqual(languageIds(off), ["go"]);
  assert.equal(rulesFor("rust", off), undefined);
  assert.equal(rulesFor("rust", { ...enabled, genericLanguages: [] }), "rust");
  assert.equal(languageIds(enabled).filter((id) => id === "rust").length, 1);
  assert.equal(rulesFor("rust", enabled), "rust");
  assert.equal(rulesFor("typescript", off), undefined);
  assert.equal(rulesFor("javascriptreact", enabled), "javascript");
  assert.equal(rulesFor("typescriptreact", enabled), "typescript");
  assert.equal(rulesFor("python", enabled), "python");
  assert.equal(rulesFor("java", enabled), "java");
  assert.equal(rulesFor("ruby", enabled), "generic");
  assert.equal(rulesFor("plaintext", enabled), undefined);
  assert.equal(rulesFor("go", enabled), "go");
});

test("registration, request rules and settings guidance agree across language switches", () => {
  for (const code of [false, true]) {
    for (const markdown of [false, true]) {
      for (const additionalLanguages of [false, true]) {
        const cfg = {
          code,
          markdown,
          additionalLanguages,
          genericLanguages: ["go", "markdown", "python"],
        };
        const registered = languageIds(cfg);
        for (const id of ["go", "markdown", "typescriptreact", "python", "rust", "ruby"]) {
          const enabled = registered.includes(id);
          assert.equal(!!rulesFor(id, cfg), enabled, id);
          assert.equal(!languageSupportIssue(id, cfg), enabled, id);
        }
      }
    }
  }
});

test("paths must match their editor language and skip hidden and dependency folders", () => {
  const root = resolve("fixture");
  const allowed = (file, id) => inside(root, join(root, file), id);
  for (const [file, id] of [
    ["a.ts", "typescript"],
    ["view.tsx", "typescriptreact"],
    ["app.cjs", "javascript"],
    ["app.mjs", "javascript"],
    ["view.jsx", "javascriptreact"],
    ["Demo.java", "java"],
    ["main.py", "python"],
    ["lib.rs", "rust"],
  ]) {
    assert.ok(allowed(file, id));
    assert.ok(!allowed(file));
    for (const dir of ["../outside", ".hidden", "vendor", "node_modules", "venv", "__pycache__"])
      assert.ok(!allowed(dir + "/" + file, id));
  }
  assert.ok(!allowed("foo.js", "typescript"));
  assert.ok(!allowed("code.txt", "rust"));
  assert.ok(!allowed("target/debug/generated.rs", "rust"));
  assert.ok(!allowed("pkg/Target/build/lib.rs", "rust"));
  assert.ok(!allowed("foo.go", "ruby"));
  for (const ext of ["env", "pem", "key", "p12", "pfx"])
    assert.ok(!allowed("private." + ext, "ruby"));
  assert.ok(!allowed("noextension", "ruby"));
});
test("shared rules respect FIM markers, suffixes, nesting, and all line modes", () => {
  assert.deepEqual(complete("generic", "return a +", ";\n}", "b;\n}\nmore"), {
    text: " b",
    stop: true,
    reason: "line",
  });
  assert.equal(complete("generic", "a.", "", "name<|file_sep|>other.rs").text, "name");
  assert.equal(complete("generic", "f(", ")", "g(x)").text, "g(x)");
  assert.equal(complete("generic", "f(", ")", "x)").text, "x");
  assert.equal(
    complete("generic", "  ", "\n  next()", "\n  call()\r\n  next()\r\n  later").text,
    "call()",
  );
  assert.equal(complete("generic", "x = ", "", "a\nb", "singleLine").text, "a");
  assert.equal(complete("generic", "x = ", ";", "a\nb", "multiline").text, "a\nb");
  assert.equal(complete("generic", "x = ", "", "a".repeat(4097)).stop, true);
});
test("Python keeps indentation once and stops at dedent, including streamed branches", () => {
  const py = (raw) => complete("python", "def add(xs):\n    ", "\n    return total", raw);
  assert.equal(py("   for x in xs:\n        total += x").text, "for x in xs:\n        total += x");
  assert.equal(py("    if x:\n        a()\n    el").stop, false);
  assert.deepEqual(py("    if x:\n        a()\n    else:\n        b()\n    more()"), {
    text: "if x:\n        a()\n    else:\n        b()",
    stop: true,
    reason: "block",
  });
  assert.equal(complete("python", "if a:\n", "", "    pass").text, "    pass");
  assert.equal(complete("python", "a[", "]", "::-1]").text, "::-1");
});
test("Java and JS preserve argument lists and reject unrelated declarations", () => {
  for (const rule of ["java", "javascript", "typescript"]) {
    assert.deepEqual(complete(rule, "return obj.", "(original);", "calculate(other);"), {
      text: "calculate",
      reason: "suffix",
      stop: true,
    });
    assert.equal(complete(rule, "return obj.", "(original);", "cal").stop, false);
    assert.equal(
      complete(
        rule,
        "  ",
        "\n}",
        "  if (ok) {\n    log('}');\n  }\n  else {\n    fail();\n  }\n  unrelated()",
      ).text,
      "if (ok) {\n    log('}');\n  }\n  else {\n    fail();\n  }",
    );
  }
  assert.equal(
    complete("java", "return a +", ";\n    }", "b;\n    }\n    static int more()").text,
    " b",
  );
  assert.equal(
    complete("typescript", "", "", "const f = () => {\n  return 1;\n};\nconst g = 2;").text,
    "const f = () => {\n  return 1;\n};",
  );
  assert.equal(
    complete("javascript", "  ", "", "\n  for (const x of xs) {\n    use(x);\n  }").text,
    "for (const x of xs) {\n    use(x);\n  }",
  );
});
test("Go dispatch respects the line mode and existing closing brace", () => {
  const gap = { left: "package p\nfunc f() {\n\t", right: "\n}\n" };
  const body = "if x {\n\t\tg()\n\t}";
  const raw = "\t" + body + "\n}";
  for (const mode of ["auto", "multiline"]) {
    assert.equal(processCompletion(gap, raw, mode, "go").text, body);
  }
  const single = processCompletion(gap, raw, "singleLine", "go");
  assert.equal(single.text, "if x {");
  assert.equal(single.stop, true);
});

test("empty call suffixes preserve method chains and partial calls keep streaming", () => {
  for (const lang of ["typescript", "javascript", "python", "java"]) {
    assert.equal(
      complete(lang, "s.", "();", 'replace("x", "y").trim();').text,
      'replace("x", "y").trim',
    );
    assert.equal(complete(lang, "s.", "(x)", "parse(other)").stop, false);
    assert.equal(complete(lang, "s.", "(x)", "parse(other).map(x)").text, "parse(other).map");
  }
});

test("keep existing arguments when a suggested call contains another call", () => {
  for (const rule of ["typescript", "javascript", "python", "java"]) {
    const result = complete(rule, "xs.", "(values)", "map(convert(x), other(y))");
    assert.equal(result.text, "map");
    assert.equal(result.stop, false);
    assert.equal(
      complete(rule, "xs.", "(values)", "map(convert(x)).filter(values)").text,
      "map(convert(x)).filter",
    );
    assert.equal(complete(rule, "xs.", "(values)", "map(convert(x)").text, "map(convert(x)");
    assert.equal(complete(rule, "xs.", "(values)", "map(convert(x));").stop, true);
  }
  assert.equal(
    complete("python", 'return ",".', "(values)", "join(str(v) for v in values)").text,
    "join",
  );
  assert.equal(complete("generic", "xs.", "(values)", "map(convert(x))").text, "map(convert(x))");
});

test("code off suppresses Go and all optional code languages, even explicit IDs", () => {
  const cfg = {
    ...enabled,
    genericLanguages: ["go", "markdown", "rust"],
    code: false,
    markdown: true,
  };
  assert.deepEqual(languageIds(cfg), ["markdown"]);
  for (const id of ["go", "typescript", "rust"]) assert.equal(rulesFor(id, cfg), undefined);
  assert.equal(rulesFor("markdown", cfg), "markdown");
  assert.deepEqual(languageIds({ ...cfg, markdown: false }), []);
});

test("Python automatic returns stop before unrelated code but keep continued expressions", () => {
  const run = (prefix, raw, mode = "auto") => complete("python", prefix, "\n", raw, mode);
  assert.equal(run("def add(a,b):\n    return a +", " b\ndef subtract(a,b):").text, " b");
  assert.equal(run("    return ", '"(" # bracket\nprint(1)').reason, "line");
  for (const [before, raw] of [
    ["    return (", "a +\n        b)"],
    ["    return ", "a + \\\n        b"],
    ['    return """', 'one\ntwo"""'],
  ])
    assert.ok(run(before, raw).text.includes("\n"));
  assert.ok(run("    return a +", " b\nprint(1)", "multiline").text.includes("\n"));
});

test("Rust preserves nested propagation and drops only copied closing syntax", () => {
  const { completionStream } = require("../out/completion");
  for (const [left, right, raw, expected] of [
    ["Some(n.checked_mul(", ")?) }", "2)?", "2"],
    ["outer(", ")?", "inner()?", "inner()?"],
    ["outer(", ")?;", "inner()?;", "inner()?"],
    ["outer(", ")?;", "inner()?)?;", "inner()?"],
    ["outer(inner(", "))?;", "arg)", "arg"],
    ["outer(", ")?;", "inner()?)?", "inner()?"],
    ["outer(", ")?;", "arg)", "arg"],
    ["lookup[", "]?;", "index]?", "index"],
    ["fn next(n: i32) -> i32 { ", " }", "\n    n + 1\n}", "n + 1"],
    ["fn n() -> i32 { ", " }", "// Compute a value\n    3\n}", "3"],
    ["fn n() -> i32 { ", " }", "// Compute a value", ""],
    ["fn n() -> i32 { ", " }", "\n    let y = 3;\n    y\n}\nfn next()", "let y = 3;\n    y"],
    [
      "fn f(x: bool) -> u8 { ",
      " }",
      "\n    if x {\n        1\n    } else { 0 }\n}\nfn next()",
      "if x {\n        1\n    } else { 0 }",
    ],
    ["fn id(s: &str) -> &str {\n    ", "\n}", "   s", "s"],
    [
      "fn f() {\n    ",
      "\n}",
      "match result {\n    Ok(v) => v,\n    Err(_) => 0,\n}\nother()",
      "match result {\n    Ok(v) => v,\n    Err(_) => 0,\n}",
    ],
  ]) {
    for (const chunks of [[raw], [...raw]]) {
      const append = completionStream({ left, right }, "auto", "rust");
      let result;
      for (const chunk of chunks) result = append(chunk);
      assert.equal(result.text, expected, raw);
    }
  }
});

test("Go and Rust line comments cannot consume a closing delimiter after the cursor", () => {
  const { completionStream } = require("../out/completion");
  for (const language of ["go", "rust"]) {
    for (const [before, tail, raw, expected] of [
      ["return ", " }", "a + b // sum\n}", "a + b"],
      ["call(", ");", "x) // ignored", "x"],
      ["call(", ")", "x // ignored", "x"],
      ["return ", " }", '"https://example.test"', '"https://example.test"'],
      ["return ", " }", '"/" /* // */', '"/" /* // */'],
      ["return ", " }", '"//" // note', '"//"'],
      ["return ", "\n}", "x // keep", "x // keep"],
      ["// existing ", " }", "comment", "comment"],
    ]) {
      for (const parts of [[raw], [...raw]]) {
        const append = completionStream({ left: before, right: tail }, "auto", language);
        let result;
        for (const part of parts) result = append(part);
        assert.equal(result.text, expected, language + " " + raw);
      }
    }
  }
});

test("inline Rust bodies and consecutive Go and Rust comments preserve the editor's brace", () => {
  const { completionStream } = require("../out/completion");
  for (const [language, left, mode, code] of [
    ["rust", "fn f() -> i32 { ", "auto", "let n = 2; // keep\n    n"],
    ["rust", "fn f() -> i32 { ", "auto", "if ready { 1 } else { 2 }"],
    ["go", "func f() int { ", "multiline", "return 2"],
    ["rust", "fn f() -> i32 { ", "multiline", "2"],
  ]) {
    const raw = code + " // result\n    // detail\n}";
    for (let split = 0; split <= raw.length; split++) {
      const append = completionStream({ left, right: " }" }, mode, language);
      append(raw.slice(0, split));
      assert.equal(append(raw.slice(split)).text, code, language + " split at " + split);
    }
  }
});

test("Rust lifetime and raw string syntax distinguish a trailing comment from literal slashes", () => {
  const prefix = "fn length(s: &'static str) -> usize { ";
  const check = (text) => complete("rust", prefix, " }", text).text;
  assert.equal(check("s.len() // length"), "s.len()");
  const raw = 'r#"a" // b"#.len()';
  assert.equal(check(raw), raw);
  assert.equal(check(raw + " // length"), raw);
});

test("Java and JS callbacks keep their closing call but leave the next statement out", () => {
  const { completionStream } = require("../out/completion");
  for (const rule of ["java", "javascript", "typescript"]) {
    const arrow = rule === "java" ? "->" : "=>";
    const body = "items.forEach(x " + arrow + " {\n    log(x);\n});";
    for (const tail of ["", "\n}"]) {
      const append = completionStream({ left: "    ", right: tail }, "auto", rule);
      for (const char of body) assert.equal(append(char).stop, false);
      assert.deepEqual(append("\nnext();"), { text: body, stop: true, reason: "block" });
    }
    const chain = "items.map(x " + arrow + " {\n    return x;\n})\n  .filter(valid);";
    assert.equal(complete(rule, "    ", "", chain).text, chain);
  }
});

test("JS and TypeScript methods keep braces inside regexes and template strings", () => {
  for (const rule of ["javascript", "typescript"]) {
    const header = rule === "typescript" ? "size(): number" : "size()";
    const method = header + " {\n    const closing = /}/;\n    return `}`.length;\n}";
    assert.equal(complete(rule, "  ", "\n}", method + "\nclear() {}").text, method);
    for (const regex of [String.raw`/https?:\/\//`, "/[//]/"]) {
      assert.equal(complete(rule, "test(", ")", regex + " // note").text, regex);
    }
    const callback = "items.forEach(x => {\n  log(x)\n})";
    assert.equal(complete(rule, "  ", "", callback + "\nother()").text, callback);
  }
});

test("trailing comments cannot hide existing punctuation in Java, JS, TS or Python", () => {
  const { completionStream } = require("../out/completion");
  for (const rule of ["java", "javascript", "typescript", "python"]) {
    const marker = rule === "python" ? "#" : "//";
    for (const [left, right, raw, expected] of [
      ["call(", ")", "x) " + marker + " note", "x"],
      ["x = ", "; }", "n; " + marker + " note", "n"],
      ["call(", "); }", "x); " + marker + " note", "x"],
      ["xs[", "]", "index " + marker + " note", "index"],
      ["call(", ", other)", "x " + marker + " note", "x"],
      ["call(", ")", '"' + marker + '" ' + marker + " note", '"' + marker + '"'],
      ["return ", "\n}", "x " + marker + " keep", "x " + marker + " keep"],
      [marker + " existing ", ")", "x " + marker + " keep", "x " + marker + " keep"],
    ]) {
      const append = completionStream({ left, right }, "auto", rule);
      let out;
      for (const char of raw) out = append(char);
      assert.equal(out.text, expected, rule + " " + raw);
    }
  }
  assert.equal(complete("python", "f(", ")", "n // 2 # half").text, "n // 2");
  const literal = '"""hello " # world"""';
  assert.equal(complete("python", "f(", ")", literal).text, literal);
  assert.equal(complete("generic", "f(", ")", "x // keep").text, "x // keep");
});
