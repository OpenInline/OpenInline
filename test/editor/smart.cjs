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

async function checks(test) {
  const { doc, editor } = await test.open("member.go");
  const end = doc.lineAt(2).range.end;
  await test.focus(editor, end);
  let probes = 0;
  const provider = vs.languages.registerCompletionItemProvider(
    { language: "go", scheme: "file" },
    {
      provideCompletionItems(document) {
        if (document !== doc) return;
        probes++;
        return ["Scan", "Text", "Err"].map(
          (x) => new vs.CompletionItem(x, vs.CompletionItemKind.Method),
        );
      },
    },
  );
  try {
    test.mock.reply = "ReadSlice()";
    const before = test.metrics().suppressed;
    await cmd("type", { text: "." });
    await test.until(() => test.metrics().suppressed > before, "unlisted method suppression");
    assert.ok(probes > 0);
    await test.offer(() => cmd("openInline.trigger"), "manual bypass");
    await cmd("editor.action.inlineSuggest.hide");
  } finally {
    provider.dispose();
  }
}

async function incompleteList(test) {
  const { doc, editor } = await test.open("member.go");
  await test.focus(editor, doc.lineAt(2).range.end);
  const selector = { language: "go", scheme: "file" };
  const target = uri("method-set.go");
  const hover = new vs.MarkdownString()
    .appendCodeblock("type Sensor struct{}", "go")
    .appendMarkdown("\n\n---\n\n")
    .appendCodeblock("func (s Sensor) Scan() bool\nfunc (s Sensor) Text() string", "go");
  const registrations = [
    vs.languages.registerCompletionItemProvider(selector, {
      provideCompletionItems(document) {
        if (document !== doc) return;
        return new vs.CompletionList(
          ["Scan", "Text"].map((name) => new vs.CompletionItem(name, vs.CompletionItemKind.Method)),
          true,
        );
      },
    }),
    vs.languages.registerTypeDefinitionProvider(selector, {
      provideTypeDefinition(document) {
        if (document === doc) return new vs.Location(target, new vs.Position(2, 5));
      },
    }),
    vs.languages.registerHoverProvider(selector, {
      provideHover(document) {
        if (document.uri.toString() === target.toString()) return new vs.Hover(hover);
      },
    }),
  ];
  try {
    test.mock.reply = "Missing()";
    const prior = test.metrics().suppressed;
    await cmd("type", { text: "." });
    await test.until(() => test.metrics().suppressed > prior, "verified incomplete member list");
    assert.ok(!test.requests.at(-1).prompt.includes("func (s Sensor)"));
    await test.offer(() => cmd("openInline.trigger"), "explicit request after incomplete list");
  } finally {
    for (const registration of registrations) registration.dispose();
  }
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

async function rejected(test) {
  const { doc, editor } = await test.open("portions.go");
  await test.focus(editor, doc.lineAt(2).range.end);
  test.mock.reply = 'Prefix(line, "ERROR ")';
  await test.offer(() => cmd("openInline.trigger"), "dismissal");
  await cmd("openInline.dismissSuggestion");

  const prior = test.metrics().suppressed;
  test.mock.reply = 'refix(line, "ERROR ")';
  await cmd("type", { text: "P" });
  await test.until(() => test.metrics().suppressed > prior, "rejected line suppressed");
  await test.offer(() => cmd("openInline.trigger"), "explicit retry");
  await test.commit(doc);
  assert.ok(doc.getText().endsWith('HasPrefix(line, "ERROR ")'));
}

module.exports = {
  fileGoal,
  checks,
  incompleteList,
  quiet,
  rejected,
};
