const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const scores = require("../benchmarks/markdown/fim-1.5b.json");

test("Markdown FIM 1.5B keeps fresh writing scores separate from VS Code replay", () => {
  const page = readFileSync("docs/performance/markdown.md", "utf8");
  const panel = [
    ...require("../benchmarks/markdown/cases.json"),
    ...require("../benchmarks/markdown/passages.json"),
  ];

  const labels = {
    base: "Qwen2.5-Coder 1.5B Base, MLX 8-bit",
    LoRA: "1.5B Base with Markdown LoRA",
    "MLX-8bit": "Markdown FIM 1.5B 8-bit",
    "MLX-4bit": "Markdown FIM 1.5B 4-bit",
    seven: "7B Base with Markdown LoRA",
  };

  const [writing, editor] = page.split("### Speed and memory in VS Code");
  assert.ok(writing.includes("Useful / 108"));
  assert.ok(editor.includes(`Useful / ${panel.length}`));

  for (const [key, label] of Object.entries(labels)) {
    const row = scores.writing108[key];
    assert.equal(row.natural + row.authored, row.useful);
    assert.ok(writing.includes(`| ${label} | ${row.useful} | ${row.factualFlags} |`), label);
  }

  for (const [key, row] of Object.entries(scores.editor90)) {
    const [median, p95] = row.provider.map((value) => value.toFixed(1) + " ms");
    const cells = [labels[key], row.useful, median, p95, row.peak.toFixed(2) + " GB"];
    assert.ok(editor.includes("| " + cells.join(" | ") + " |"), key);
    assert.ok(row.useful <= row.offers && row.offers <= panel.length);
  }
});
