const { test } = require("node:test");
const assert = require("node:assert/strict");
const { completionStream } = require("../out/completion");
const { casesFor } = require("../benchmarks/languages/cases.cjs");
const { windowFor, promptFor } = require("../out/fim");
const cases = require("../benchmarks/languages/java-stopping.json");

function stream(source, chunks, mode = "auto") {
  const [left, right] = source.split("<gap>");
  const append = completionStream({ left, right }, mode, "java");
  let result;
  for (const chunk of chunks) result = append(chunk);
  return result;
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

for (const { id, source, answer, extra } of cases) {
  test("Java stopping across stream boundaries: " + id, () => {
    const raw = answer + extra;
    for (let i = 0; i <= raw.length; i++) {
      const chunks = [raw.slice(0, i), raw.slice(i)];
      assert.equal(stream(source, chunks).text, answer, "split at " + i);
    }
    assert.equal(stream(source, [...raw]).text, answer);
  });
}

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
