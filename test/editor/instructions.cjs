const vs = require("vscode");
const assert = require("node:assert/strict");
const { cmd, uri, mark } = require("./fixture.cjs");
const goSamples = require("./go-samples.cjs");

async function projectSchema() {
  const project = uri(".openinline.json");
  await mark(".openinline.json", '{ "markdown": {  } }');
  await vs.workspace.openTextDocument(project);
  const suggestions = await cmd(
    "vscode.executeCompletionItemProvider",
    project,
    new vs.Position(0, 16),
  );
  const fields = suggestions.items.map((i) =>
    typeof i.label === "string" ? i.label : i.label.label,
  );
  assert.ok(
    fields.includes("convention") && fields.includes("example"),
    "Missing project schema fields: " + fields,
  );
}

async function guided(test, file, source, convention, instruction, answer, example) {
  const { change, requests, until, offer } = test;
  const seeded = Object.hasOwn(goSamples, file);
  const { editor, doc } = await test.open(file, seeded ? undefined : source);
  assert.equal(doc.getText(), source, file);
  await test.focus(editor, doc.positionAt(source.length));
  const prior = requests.length;
  const other = "Other language convention";
  await mark(
    ".openinline.json",
    JSON.stringify({
      go: { convention: doc.languageId === "go" ? convention : other },
      ...(doc.languageId === "python" ? { python: { convention } } : {}),
      markdown: {
        convention: example ? convention : other,
        example: example ?? "Example from Markdown",
      },
    }),
  );
  assert.equal(requests.length, prior);
  test.mock.reply = answer;

  async function input(text, suffix = "") {
    const count = requests.length;
    await mark("guide-" + file + "-completeWithInstructions" + suffix, text);
    await offer(() => cmd("openInline.completeWithInstructions"), file + suffix);
    assert.ok(requests.length > count, file + suffix);
    return requests.at(-1).prompt;
  }

  let watcher;
  if (file === "guided.md") {
    watcher = vs.workspace.createFileSystemWatcher("**/background.go");
    watcher.onDidCreate(() => mark("background-seen"));
  }
  let prompt;
  try {
    prompt = await input(instruction);
  } finally {
    watcher?.dispose();
  }
  assert.ok(prompt.includes(convention) && prompt.includes(instruction), prompt);
  assert.ok(!prompt.includes(other) && !prompt.includes("Example from Markdown"), prompt);
  if (example) assert.ok(prompt.includes(example), prompt);
  await test.commit(doc);
  assert.equal(doc.getText(), source + answer, file);
  await cmd("undo");
  await until(() => doc.getText() === source, "undo guided completion");

  const after = requests.length;
  await offer(() => cmd("openInline.trigger"), "ordinary " + file);
  assert.ok(requests.length > after, "fresh ordinary request");
  const ordinary = requests.at(-1).prompt;
  for (const text of [instruction, convention, example].filter(Boolean))
    assert.ok(!ordinary.includes(text), ordinary);
  await cmd("editor.action.inlineSuggest.hide");

  const skipped = await input("Only this instruction", "-skip");
  assert.ok(skipped.includes("Only this instruction"), skipped);
  for (const text of [convention, example].filter(Boolean))
    assert.ok(!skipped.includes(text), skipped);
  await cmd("editor.action.inlineSuggest.hide");

  await change("exclude", ["**/.openinline.json"]);
  const isolated = await input("Use only my hint", "-excluded");
  assert.ok(isolated.includes("Use only my hint") && !isolated.includes(convention), isolated);
  await change("exclude", []);
  await cmd("editor.action.inlineSuggest.hide");
  return prompt;
}

async function instructions(test) {
  await guided(
    test,
    "guided.go",
    goSamples["guided.go"].split("|")[0],
    "Use the arguments",
    "Add the second value",
    " b",
  );
  const [afterGuard] = goSamples["guided-guard.go"].split("|");
  const nextGuard = "Return 5 for tile 4";
  const guardPrompt = await guided(
    test,
    "guided-guard.go",
    afterGuard,
    "Use early returns",
    nextGuard,
    "if n == 4 {\n\t\treturn 5\n\t}",
  );
  assert.ok(guardPrompt.includes(afterGuard + "// " + nextGuard + "\n<|fim_suffix|>"), guardPrompt);
  if (
    test.extension.packageJSON.contributes.configuration.properties[
      "openInline.additionalDefinitions"
    ]
  ) {
    await test.change("additionalLanguages", true);
    const prompt = await guided(
      test,
      "guided.py",
      "def total(a, b):\n    return a",
      "Use both inputs",
      "Add b",
      " + b",
    );
    assert.ok(prompt.includes("# Use both inputs\n# Add b\n"));
  }
  await test.change("markdown", true);
  await guided(
    test,
    "guided.md",
    "# Release\n\nIssue: ",
    "Use the OPS key",
    "Reference ticket 284",
    "OPS-284",
    "Issue: OPS-179",
  );
}

async function anotherModel(test) {
  const { open, focus, offer, requests, mock, commit, until } = test;
  const prefix = "package demo\n\nfunc double(n int) int {\n\treturn n";
  const source = prefix + "\n}\n";
  const { doc, editor } = await open("once.go", source);
  await focus(editor, doc.positionAt(prefix.length));
  mock.models = ["smoke", "alternate"];
  mock.reply = " + n";
  await offer(() => cmd("openInline.trigger"), "original model");
  assert.equal(requests.at(-1).model, "smoke");
  await cmd("editor.action.inlineSuggest.hide");

  mock.reply = " * 2";
  await mark("guide-other-model", "alternate");
  await offer(() => cmd("openInline.completeWithAnotherModel"), "one-time model");
  assert.equal(requests.at(-1).model, "alternate");
  await commit(doc);
  assert.equal(doc.getText(), prefix + " * 2\n}\n");
  await cmd("undo");
  await until(() => doc.getText() === source, "undo one-time completion");
  await focus(editor, doc.positionAt(prefix.length));
  mock.reply = " + n";
  const count = requests.length;
  await offer(() => cmd("openInline.trigger"), "return to original model");
  assert.equal(requests.length, count + 1);
  assert.equal(requests.at(-1).model, "smoke");
  await cmd("editor.action.inlineSuggest.hide");
}

module.exports = { projectSchema, instructions, anotherModel };
