const vs = require("vscode");
const assert = require("node:assert/strict");
const samples = require("./java-samples.cjs");
const { cmd, uri } = require("./fixture.cjs");

// Runs without a JDK or a language server. VS Code resolves a real location
// and the installed extension reads the unsaved target through the editor.
module.exports = async function languageContext(test) {
  const target = uri("Catalog.java");
  const sibling = await vs.workspace.openTextDocument(target);
  const [source] = samples["Client.java"].split("|");
  const { doc, editor } = await test.open("Client.java");
  const position = doc.positionAt(source.length);
  let calls = 0;
  const provider = vs.languages.registerTypeDefinitionProvider(
    { language: "java", scheme: "file" },
    {
      provideTypeDefinition(document, at) {
        if (document !== doc || at.character !== source.lastIndexOf("catalog")) return [];
        calls++;
        return [new vs.Location(target, new vs.Position(0, 7))];
      },
    },
  );
  test.mock.reply = "tchName()";
  async function ask(stage) {
    await cmd("editor.action.inlineSuggest.hide");
    await test.focus(editor, position);
    const start = test.requests.length;
    await test.offer(() => cmd("openInline.trigger"), "Java definition " + stage);
    assert.ok(test.requests.length > start, "expected a fresh request");
    return test.requests.at(-1).prompt;
  }
  try {
    assert.doesNotMatch(await ask("before opt-in"), /Catalog\.java/);
    assert.equal(calls, 0);
    await test.change("additionalDefinitions", true);
    const before = test.metrics().lookupMatches;
    const first = await ask("after opt-in");
    assert.match(first, /Catalog\.java[\s\S]*fetchName\(\)/);
    assert.doesNotMatch(first, /private-body|clear\(/);
    assert.equal(test.metrics().lookupMatches, before + 1);
    const edit = new vs.WorkspaceEdit();
    edit.replace(
      target,
      sibling.lineAt(1).range,
      "    public String fetchTitle() { return null; }",
    );
    assert.ok(await vs.workspace.applyEdit(edit));
    const changed = await ask("after unsaved edit");
    assert.match(changed, /fetchTitle\(\)/);
    assert.doesNotMatch(changed, /fetchName/);
    await test.change("exclude", ["**/Catalog.java"]);
    assert.doesNotMatch(await ask("with exclusion"), /Catalog\.java/);
    await test.change("exclude", []);
    await test.change("languageSettings", {
      java: { relatedContextBytes: 0, prefixCharacters: 10, suffixCharacters: 1 },
    });
    const prior = calls;
    const prompt = await ask("with zero budget");
    assert.equal(calls, prior);
    assert.equal(prompt, "<|fim_prefix|>catalog.fe<|fim_suffix|>;\n<|fim_middle|>");
    await test.commit(doc);
    assert.ok(doc.getText().includes("catalog.fetchName();"));
  } finally {
    provider.dispose();
  }
};
