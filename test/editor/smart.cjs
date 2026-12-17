const assert = require("node:assert/strict");
const { setTimeout: sleep } = require("node:timers/promises");
const vs = require("vscode");
const { cmd, mark, uri } = require("./fixture.cjs");

async function fileGoal(test) {
  const { doc, editor } = await test.open("portions.go");
  const goal = "Count only uppercase ERROR lines.";
  const end = doc.lineAt(2).range.end;
  const request = async (e, p) => {
    await test.focus(e, p);
    await test.offer(() => cmd("openInline.trigger"), "goal completion");
    const prompt = test.requests.at(-1).prompt;
    await cmd("editor.action.inlineSuggest.hide");
    return prompt;
  };
  test.mock.reply = 'Prefix(line, "ERROR ")';
  assert.ok(!(await request(editor, end)).includes(goal));
  await mark("guide-session-goal", goal);
  await cmd("openInline.setSessionGoal");
  assert.ok((await request(editor, end)).includes(goal));
  const other = await test.open("sum.go");
  assert.ok(!(await request(other.editor, other.doc.lineAt(3).range.end)).includes(goal));
  const original = await vs.window.showTextDocument(doc);
  assert.ok((await request(original, end)).includes(goal));
  await cmd("openInline.clearSessionGoal");
  assert.ok(!(await request(original, end)).includes(goal));
}

async function quiet(test) {
  const { doc, editor } = await test.open("finished.go");
  await test.focus(editor, doc.lineAt(2).range.end);
  const count = test.requests.length;
  await cmd("type", { text: "\n" });
  await sleep(350);
  assert.equal(test.requests.length, count);
  test.mock.reply = "func other() {}";
  await test.offer(() => cmd("openInline.trigger"), "explicit declaration");
  assert.ok(test.requests.length > count);
}

module.exports = {
  fileGoal,
  quiet,
};
