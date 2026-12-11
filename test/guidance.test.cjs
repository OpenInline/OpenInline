const { test } = require("node:test");
const assert = require("node:assert/strict");
const { guidedInput, validateGuidance } = require("../out/guidance");
const { promptFor } = require("../out/fim");
const { guidedCases, stressCases, guidedPrompt } = require("../benchmarks/context/guided.cjs");
test("instructions never change the source gap or remove existing declarations", () => {
  const gap = Object.freeze({ left: "func f() {\n\t", right: "\n}" });
  const snippets = Object.freeze([{ name: "types.go", text: "type Item int" }]);
  const input = guidedInput(gap, snippets, "go", {
    instruction: "Use $&",
    convention: "Check errors",
    example: "unrelated",
  });
  assert.equal(input.snippets, snippets);
  assert.equal(input.gap.left, "// Check errors\n// Use $&\n" + gap.left);
  assert.equal(input.gap.right, gap.right);
  assert.equal(gap.left, "func f() {\n\t");
});
test("reject multiline text, model delimiters and HTML comment escapes", () => {
  for (const value of [
    "\r",
    "\n",
    "\t",
    "\u2028",
    "<|endoftext|>",
    "<fim_middle>",
    "<!--",
    "-->",
    "text --!> outside",
    "a".repeat(241),
  ]) {
    assert.ok(validateGuidance(value));
    assert.throws(() =>
      guidedInput({ left: "", right: "" }, [], "markdown", { instruction: value }),
    );
  }
  assert.equal(validateGuidance("a".repeat(240)), undefined);
  assert.equal(validateGuidance("🐹".repeat(240)), undefined);
  assert.ok(validateGuidance("🐹".repeat(241)));
});
test("guided benchmark pairs preserve the gap and use different example values", () => {
  const rows = stressCases();
  assert.equal(guidedCases().length, 48);
  for (const r of rows) {
    const { gap, prompt } = guidedPrompt(r, "base");
    assert.equal(prompt, promptFor(gap, "qwen", [], r.file));
    assert.equal(r.left, r.opposite.left);
    assert.equal(r.right, r.opposite.right);
    assert.notEqual(r.answer, r.opposite.answer);
    assert.equal(r.unrelated.lang, r.lang);
    assert.notEqual(r.convention, r.unrelated.convention);
    const all = guidedPrompt(r, "all");
    assert.deepEqual(all.gap, gap);
    assert.ok(all.prompt.includes(r.hint) && all.prompt.includes(r.convention));
    if (r.example) {
      assert.ok(all.prompt.includes(r.example));
      assert.ok(!r.example.includes(r.answer));
    }
  }
});
test("Markdown examples reach custom templates even without a context placeholder", () => {
  const gap = { left: "Issue: ", right: "\n" };
  const input = guidedInput(
    gap,
    [],
    "markdown",
    { example: "Issue: OPS-31", instruction: "Use 284" },
    "custom",
  );
  const prompt = promptFor(
    input.gap,
    "custom",
    input.snippets,
    "doc.md",
    "P{{prefix}}S{{suffix}}M",
  );
  assert.ok(prompt.includes("<!-- Example: Issue: OPS-31 -->"));
  assert.ok(prompt.includes("<!-- Use 284 -->"));
  assert.equal(gap.left, "Issue: ");
});
