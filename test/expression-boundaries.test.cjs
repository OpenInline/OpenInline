const { test } = require("node:test");
const check = require("./check-stream.cjs");

test("Go completes selectors without replacing existing arguments", () => {
  check("go", "store.", "(old)", "Lookup(next)", "Lookup");
  check("go", "slices.", "(values)", "Sort(items)\nmore()", "Sort");
  check("go", "m.", "(key)", 'Factory().Find(call(")"))', "Factory().Find");
  check("go", "m.", "(key)", "Factory().Name", "Factory().Name");
  check("go", "list.", "", "Add(item)", "Add(item)");
  check("go", "// store.", "(old)", "Lookup(next)", "Lookup(next)");
  check("go", 'example := "store.', '(old)"', "Lookup(next)", "Lookup(next)");
});

test("Go keeps a callback body and skips the enclosing call's closing syntax", () => {
  const body = 'func(i, j int) bool {\n\tlog.Print(")")\n\treturn xs[i] < xs[j]\n}';
  check("go", "sort.Slice(xs, ", ")", body + ")\nlog.Print(xs)", body);
  check("go", "sort.Slice(xs, ", ")", body, body, "adaptive");
  check("go", "sort.Slice(xs, ", ")", body, "func(i, j int) bool {", "singleLine");
});

test("Go ignores function boundaries inside raw strings and block comments", () => {
  const sample = "func first() {\n}\nfunc second() {}";
  for (const [open, close] of [
    ["const example = \x60", "\x60"],
    ["/*", "*/"],
  ]) {
    check("go", open, "\nvar n = 1", sample + close, sample + close);
    const body = open + sample + close + "\nfunc real() {\n}";
    check("go", "", "\nvar n = 1", body + "\nfunc extra() {}", body);
  }
});

test("Rust iterator closures leave chaining and extra arguments intact", () => {
  const body = "|x| {\n    x + 1\n}";
  check("rust", "xs.iter().map(", ").collect::<Vec<_>>();", body + ")", body);
  const typed = 'move |x: i32| -> i32 {\n    log(")");\n    x + 1\n}';
  check("rust", "map(", ");", typed + ");\nnext();", typed);
  check("rust", "combine(", ")", body + ", 1)", body + ", 1");
});

test("Rust handles scoped visibility and let-else without consuming another statement", () => {
  for (const block of [
    "pub(crate) fn f() {\n    go();\n}",
    "pub(super) async fn run() {\n    go().await;\n}",
    "pub(in crate::util) fn f() {}",
    "let Some(x) = value else {\n    return;\n};",
  ]) {
    check("rust", "    ", "", block + "\nunrelated();", block);
    check("rust", "    ", "", block + "\nunrelated();", block + "\nunrelated();", "multiline");
  }
  const expr = "let n = if ok { 1 } else { 2 };\nuse_value(n);";
  check("rust", "    ", "", expr, expr);
});

test("Rust ignores delimiters and comment markers inside nested block comments", () => {
  const body = 'if ok {\n    /* outer /* inner */ }\n    // done */\n    print!("/*");\n}';
  check("rust", "    ", "", body + "\nextra();", body);
  check("rust", "f(", ")", "x /* a /* b */ // c */)", "x /* a /* b */ // c */");
  const literal = 'if ok {\n    log(r#"/* } */"#);\n}';
  check("rust", "", "", literal + "\nextra();", literal);
});

for (const lang of ["javascript", "typescript"]) {
  test(lang + " keeps nested elements and trims only the editor's JSX closing tag", () => {
    for (const child of ["{label}", "<p>{value}</p>", "<p />", '{"</p>"}', '<p title=">">ok</p>']) {
      check(lang, "const node = <p>", "</p>;", child + "</p>;", child);
      check(lang, "<p>", "</p>", child, child);
    }
    check(lang, "<>", "</>;", "<Card /></>", "<Card />");
    check(lang, "<Box.Body>", "</Box.Body>", "hello</Box.Body>", "hello");
    check(lang, "<div>", "</div>", "<span>hello</span>", "<span>hello</span>");
  });

  test(lang + " preserves parenthesized render callbacks inside a call", () => {
    const callback = "item => (\n  <li>{item.name}</li>\n)";
    check(lang, "const list = items.map(", ");", callback + ");\nother()", callback);
    check(lang, "items.map(", ")", callback, callback);
    check(lang, "items.map(", ")", callback, "item => (", "singleLine");
  });
}

test("Python keeps list comprehensions without copying the closing bracket", () => {
  for (const body of [
    "x * x\n        for x in xs\n        if x > 0",
    "row\n        async for row in source",
    "x[0] for x in xs\n        if x[0] != ']'",
  ]) {
    check("python", "    return [", "]", body + "]\nother()", body);
  }
  check("python", "xs = [", "]", '"for"\nother()', '"for"');
  check("python", "xs = [", "]", "n\nfoo()", "n");
});

test("Java stream chains keep intermediate calls but leave the semicolon in the editor", () => {
  const chain = "filter(Objects::nonNull)\n        .toList()";
  check("java", "return items.stream().", ";", chain + ";\nother();", chain);
  check("java", "return items.stream().", ";", chain, chain, "adaptive");
  check("java", "return items.stream().", ";", chain, "filter(Objects::nonNull)", "singleLine");
  const mapped = 'map(x -> { log(";"); return x; })\n    .toList()';
  check("java", "return items.stream().", ";", mapped + ";", mapped);
  check("java", "return items.", ";", "size()\nnext();", "size()");
});

test("Go selectors can start before the gap and use multiline arguments", () => {
  check("go", "slices.So", "(values)", "rt(items)", "rt");
  check("go", "slices.So", "(values)", "rt(\n\titems,\n)", "rt");
  check("go", "store.Lo", "(key)", 'okup(keyFrom(")")) // result', "okup");
  check("go", "store.Lo", "(key)", "okup(new)\nother()", "okup");
  check("go", "store.Lo", "", "okup(new)", "okup(new)");
  check("go", "// store.Lo", "(key)", "okup(new)", "okup(new)");
  check("go", 'msg := "store.Lo', '(key)"', "okup(new)", "okup(new)");
});

test("a trailing comment cannot hide arguments already supplied by the editor", () => {
  for (const rule of ["go", "java", "typescript", "javascript", "python", "rust"]) {
    const comment = rule === "python" ? " # fallback" : " // fallback";
    check(rule, "store.", "(key)", "get(other)" + comment, "get");
    check(rule, "store.", "(key)", "get(other)" + comment + "\nother()", "get");
    check(rule, "store.", "(key)", "get" + comment, "get");
    check(rule, "store.", "(key)", 'get("' + comment + '")' + comment, "get");
    check(rule, "store.", "(key)", "get(other).find(key)" + comment, "get(other).find");
    check(rule, "store.", "", "get(key)" + comment, "get(key)" + comment);
    check(rule, comment + " store.", "(key)", "get(other)" + comment, "get(other)" + comment);
  }
  check("java", "return Math.", "(a, b);", "max(x,y); // larger", "max");
  check("python", "return s.", "(key)", "get(key, None) # fallback", "get");
});

test("Python lists can begin with a newline before the first element", () => {
  const body = "\n        f(x)\n        for x in values\n        if x[0] != ']'";
  check("python", "    return [", "]", body + "\n    ]\nother()", body);
  check("python", "    return [", "]", body, body);
  check("python", "    return [", "]", body, "", "singleLine");
  check("python", "    return [", "]", "\n    f(n)\nother()", "\n    f(n)");
});

test("Java ends a stream at the last complete call when the editor supplies the semicolon", () => {
  const chain = "filter(Objects::nonNull)\n        .map(String::trim)\n        .toList()";
  check("java", "return items.stream().", ";", chain + "\nother();", chain);
  check("java", "return items.stream().", ";", chain + "\n}", chain);
  const lambda =
    "filter(Objects::nonNull)\n        .map(x -> {\n            log(x);\n            return x;\n        })\n        .toList()";
  check("java", "return items.stream().", ";", lambda + "\nextra();", lambda);
  check(
    "java",
    "return items.stream().",
    ";",
    chain + "\nother()",
    chain + "\nother()",
    "multiline",
  );
});
