const { test } = require("node:test");
const assert = require("node:assert/strict");
const { completionStream } = require("../out/completion");
const { casesFor } = require("../benchmarks/languages/cases.cjs");
const { windowFor, promptFor } = require("../out/fim");
const cases = require("../benchmarks/languages/java-stopping.json");

function stream(source, chunks, mode = "auto", limit = false) {
  const [left, right] = source.split("<gap>");
  const append = completionStream({ left, right }, mode, "java");
  for (const chunk of chunks) append(chunk);
  return append.finish(limit);
}

test("Java benchmarks keep the original 27 prompts distinct from the stopping cases", () => {
  const rows = casesFor("java");
  const prompts = new Set();
  for (const { id, source, answer } of rows) {
    const [left, right] = source.split("<gap>");
    const gap = windowFor({ left, right }, "responsive");
    const prompt = promptFor(gap, "qwen", [], "Demo.java");
    assert.ok(!prompts.has(prompt), id);
    prompts.add(prompt);
    assert.equal(stream(source, [...answer]).text, answer, id);
  }
  assert.equal(prompts.size, 27 + cases.length);
});

test("automatic Java block stops preserve nested expressions, throws and branch continuations", () => {
  for (const body of [
    "protected <T> T first(List<T> items) throws IOException {\n    return items.get(0);\n}",
    "private void write()\n{\n    synchronized (this) { send(); }\n}",
    "synchronized (lock) {\n    if (ready) { run(); }\n}",
    "Runnable work = () -> {\n    run();\n};",
    "runAsync(() -> {\n    run();\n});",
    "try {\n    run();\n} catch (IOException e) {\n    fail();\n}\nfinally {\n    close();\n}",
  ]) {
    const raw = body + "\nother();";
    for (const mode of ["auto", "adaptive"]) {
      const result = stream("    <gap>\n}", [...raw], mode);
      assert.deepEqual(result, { text: body, reason: "block", stop: true }, body);
    }
    assert.equal(stream("    <gap>", [raw], "multiline").text, raw);
    assert.equal(stream("    <gap>", [raw], "singleLine").text, raw.split("\n")[0]);
  }
});

test("a Java block inside an expression can continue on the next line", () => {
  for (const raw of [
    "items.stream().map(x -> {\n    return x + 1;\n})\n.toList();",
    "items.forEach(x -> {\n    use(x);\n}\n);",
    "int x = get();\nif (x < 0) {\n    return;\n}\nuse(x);",
    "return new Builder() {\n    public void run() {}\n}\n.build();",
  ]) {
    assert.equal(stream("    <gap>", [...raw]).text, raw);
  }
});

test("Java filters only an entire identical right operand at the end of generation", () => {
  for (const source of [
    "return count == <gap>;",
    "if (count == <gap>) {",
    "if (ok && count==<gap> || skip)",
  ]) {
    assert.equal(stream(source, ["co", "unt"]).reason, "filter");
    for (const value of ["count2", "count + 1", "count()", "count[i]", "count.get()", "count++"]) {
      assert.equal(stream(source, ["count", value.slice(5)]).text.trim(), value);
    }
  }
  for (const source of [
    "return count != <gap>;",
    "return this.count == <gap>;",
    "return offset + count == <gap>;",
    "return count == <gap> + 1;",
    "return count == <gap>2;",
    "return count == <gap>.next();",
    "boolean b = count == count;\nreturn <gap>;",
    "boolean test(double count) { return count == <gap>; }",
    "float count;\nreturn count == <gap>;",
    "volatile int count;\nreturn count == <gap>;",
    "return count == <gap>; }\nvolatile long count;",
    "// return count == <gap>;",
    "/* return count == <gap>; */",
    'print("return count == <gap>;");',
    'String doc = """\nreturn count == <gap>;\n""";',
  ]) {
    assert.equal(stream(source, ["count"]).text.trim(), "count", source);
  }
});

test("Java rejects long identical call cycles within one expression regardless of chunking", () => {
  for (const text of [
    "path" + ".parent().resolve(key)".repeat(7),
    "key" + ' + "-" + item.read().name()'.repeat(6),
    "build(" + "first.value() + next.value(), first.time(zone, units), ".repeat(5) + "end)",
  ]) {
    for (const limit of [false, true]) {
      for (const chunks of [[text], [...text], [text.slice(0, 29), text.slice(29)]]) {
        assert.equal(stream("return <gap>;", chunks, "auto", limit).text, "");
      }
    }
  }
});

test("Java preserves ordinary repetitions, changing arguments, comments and quoted text", () => {
  const repeated = ".read().next()".repeat(10);
  for (const text of [
    "new Row(" + "null, ".repeat(11) + "true)",
    "new int[] {" + "1, ".repeat(20) + "2}",
    "builder.append(x).append(x).append(x).build()",
    "table" + Array.from({ length: 12 }, (_, i) => '.add("' + i + '")').join(""),
    "/*" + repeated + "*/ load()",
    "value // " + repeated,
    '"escaped\\"' + repeated + '"',
    '"""\n' + repeated + '\n"""',
    "store.write(0); ".repeat(8).trim(),
  ]) {
    assert.equal(stream("    <gap>", [text], "multiline").text, text);
  }
  assert.equal(stream('String query = "<gap>";', [repeated]).text, repeated);
});

test("a Java token limit keeps complete edits and recovers a full statement before a broken tail", () => {
  for (const [source, raw, expected] of [
    ["    <gap>", "first();\nsecond(", "first();"],
    ["    <gap>", "first();\nsecond(); // done", "first();\nsecond(); // done"],
    ["for (int i = start(); <gap>) {", "i < size; i++", "i < size; i++"],
    ["    <gap>", "first();\nsecond();", "first();\nsecond();"],
    ["    <gap>", 'log("a;b");\nnext.', 'log("a;b");'],
    ["    <gap>", "work(() -> { send();\n     next(", ""],
    ["    <gap>", "for (int i = 0; i <", ""],
    ["    <gap>", "void run() {\n  call();\n}", "void run() {\n  call();\n}"],
    ["    <gap>", "/* ; */ send(", ""],
    ["    <gap>", 'String s = """\n;\ncontent', ""],
    ["    <gap>", "work();\n/* not done", "work();"],
    ["    <gap>", "first();\nnext.\n", "first();"],
    ["    <gap>", 'log("unterminated', ""],
    ["return <gap>;", "read()", "read()"],
    ["return <gap>;", "index++", "index++"],
    ["return <gap>;", "row.", ""],
    ["return <gap>);", "read(x", "read(x"],
    ["return <gap>fallback);", "read(key, ", "read(key,"],
    ["for (<gap>) {", "int i=0; i<n; i++", "int i=0; i<n; i++"],
    ["    first();\n    <gap>", "first();\nsecond(", ""],
  ]) {
    for (const chunks of [[raw], [...raw]]) {
      assert.equal(stream(source, chunks, "auto", true).text, expected, raw);
    }
  }
});

test("Java cutoff respects escaped quotes and existing closing syntax after recovery", () => {
  const open = 'String label = "read \\"';
  assert.equal(stream("    <gap>", [open], "auto", true).text, "");
  assert.equal(stream("    <gap>", [open + '"'], "auto", true).text, open + '"');
  assert.equal(stream("return <gap>;", ["read();\nwrite("], "multiline", true).text, "read()");
});

test("a partial tail before an existing semicolon can still leave a complete Java statement", () => {
  for (const tail of ["row.", "total =", 'String title = "unfinished']) {
    const raw = "read();\n" + tail;
    for (const chunks of [[raw], [...raw]]) {
      const result = stream("return <gap>;", chunks, "multiline", true);
      assert.equal(result.text, "read()");
      assert.equal(result.reason, "limit");
    }
  }
  const complete = "read();\nwrite()";
  assert.equal(stream("    <gap>;", [complete], "multiline", true).text, complete);
});
