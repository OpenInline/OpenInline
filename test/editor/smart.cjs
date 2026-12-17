const assert = require("node:assert/strict");
const { setTimeout: sleep } = require("node:timers/promises");
const vs = require("vscode");
const { cmd, mark, uri } = require("./fixture.cjs");

async function portions(test) {
  const { doc, editor } = await test.open("portions.go");
  const end = doc.lineAt(2).range.end;
  const before = doc.getText();
  const text = 'Prefix(line, "ERROR ")';
  const result = before + text;
  const step = () => cmd("openInline.acceptPortion");
  const back = () => cmd("openInline.undoPortion");
  for (const mode of ["previewFirst", "acceptFirst"]) {
    await test.change("partialAcceptance", mode);
    await test.focus(editor, end);
    test.mock.reply = text;
    await test.offer(() => cmd("openInline.trigger"), mode);
    const count = test.requests.length;
    if (mode === "previewFirst") {
      await step();
      assert.equal(doc.getText(), before);
    }
    await step();
    assert.equal(doc.getText(), before + "Prefix(");
    await step();
    assert.equal(doc.getText(), before + "Prefix(line, ");
    await back();
    assert.equal(doc.getText(), before + "Prefix(");
    await back();
    assert.equal(doc.getText(), before);
    await step();
    assert.equal(doc.getText(), before + "Prefix(");
    await test.commit(doc);
    assert.equal(doc.getText(), result);
    await back();
    assert.equal(doc.getText(), result);
    assert.equal(test.requests.length, count);
    await editor.edit((b) => b.delete(new vs.Range(end, doc.lineAt(2).range.end)));
  }
}

async function hybrid(test) {
  const { doc, editor } = await test.open("hybrid.go");
  const at = doc.lineAt(2).range.end;
  const before = doc.getText().slice(0, doc.offsetAt(at));
  const after = doc.getText().slice(doc.offsetAt(at));
  const parts = [
    "total := 0\n\t",
    "fmt.Fprintf(",
    "out, ",
    '"%s: %d", ',
    "strings.ToUpper(name), ",
    "total)\n\t",
    "finish()",
  ];
  const expected = (count) =>
    before +
    parts
      .slice(0, count)
      .join("")
      .replaceAll("\n", doc.eol === vs.EndOfLine.CRLF ? "\r\n" : "\n") +
    after;
  await test.focus(editor, at);
  test.mock.reply = parts.join("");
  await test.offer(() => cmd("openInline.trigger"), "hybrid completion");
  const requests = test.requests.length;
  const prior = test.metrics();
  for (let count = 1; count < parts.length; count++) {
    await cmd("openInline.acceptPortion");
    assert.equal(doc.getText(), expected(count), "after step " + count);
  }
  // Back up over a newline and a nested call, then let Tab accept both.
  for (const count of [5, 4]) {
    await cmd("openInline.undoPortion");
    assert.equal(doc.getText(), expected(count), "step back to " + count);
  }
  await test.commit(doc);
  assert.equal(doc.getText(), expected(parts.length));
  assert.equal(test.requests.length, requests);
  await test.until(() => test.metrics().accepted > prior.accepted, "confirmed hybrid acceptance");
  const stats = test.metrics();
  assert.equal(stats.accepted, prior.accepted + 1);
  assert.equal(stats.acceptedChars, prior.acceptedChars + parts.join("").length);
  assert.equal(stats.offered, prior.offered);
  assert.equal(stats.calls, prior.calls);
}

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

async function otherLanguages(test) {
  for (const [name, prefix, first, rest] of [
    ["portions.py", "result = ", "transform(", "data, size)"],
    ["portions.md", "For local tests, ", "run the suite, ", "then check the report."],
  ]) {
    const { doc, editor } = await test.open(name, prefix);
    await test.focus(editor, doc.lineAt(0).range.end);
    test.mock.reply = first + rest;
    await test.offer(() => cmd("openInline.trigger"), name);
    await cmd("openInline.acceptPortion");
    assert.equal(doc.getText(), prefix + first, name);
    await cmd("openInline.undoPortion");
    assert.equal(doc.getText(), prefix, name);
    await test.commit(doc);
    assert.equal(doc.getText(), prefix + first + rest, name);
  }
}

module.exports = {
  portions,
  hybrid,
  fileGoal,
  checks,
  incompleteList,
  quiet,
  rejected,
  otherLanguages,
};
