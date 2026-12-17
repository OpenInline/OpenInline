const assert = require("node:assert/strict");
const { setTimeout: sleep } = require("node:timers/promises");
const vs = require("vscode");
const { cmd } = require("./fixture.cjs");
const programs = require("../../benchmarks/editing/cases.cjs");

// Run reference insertions through the packaged provider. The trusted sources
// are checked separately by benchmarks/editing/check.cjs. Never execute a reply.
module.exports = async function editing(test) {
  let accepts = 0,
    quiet = 0;
  for (const app of programs) {
    const { editor, doc } = await test.open("typing-" + app.id + ".go", "package main\n");
    const normalized = () => doc.getText().replace(/\r\n/g, "\n");
    for (const step of app.steps) {
      const before = step.expected ? step.left : step.left.slice(0, -1);
      assert.ok(before.startsWith(normalized()), step.id);
      const added = before.slice(normalized().length);
      const end = () => doc.lineAt(doc.lineCount - 1).range.end;
      await editor.edit((edit) => edit.insert(end(), added));
      await test.focus(editor, end());
      assert.equal(normalized(), before);
      if (step.expected) {
        test.mock.reply = step.expected;
        await test.offer(() => cmd("openInline.trigger"), step.id);
        await test.commit(doc);
        assert.equal(normalized(), step.left + step.expected, step.id);
        accepts++;
      } else {
        await test.change("autoTrigger", true);
        const start = test.requests.length;
        test.mock.reply = "func main() {}";
        await cmd("type", { text: "\n" });
        await sleep(280);
        assert.equal(test.requests.length, start, step.id);
        assert.equal(normalized(), app.source);
        await test.change("autoTrigger", false);
        quiet++;
      }
    }
  }
  console.log("Editing controls passed:", accepts, "accepted steps and", quiet, "quiet endings.");
};
