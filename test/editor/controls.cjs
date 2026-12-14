const vs = require("vscode");
const assert = require("node:assert/strict");
const { setTimeout: sleep } = require("node:timers/promises");
const { cmd, config, mark, marked, uri } = require("./fixture.cjs");

// A deterministic provider exercises the public gopls boundary offline.
async function definitions(test) {
  const { requests, mock, change, offer, until } = test;
  mock.reply = "Name";
  const declaration = "package demo\n\ntype Row struct { Name string }\n";
  const target = uri("types.go");
  const sibling = await vs.workspace.openTextDocument(target);
  assert.equal(sibling.getText(), declaration);
  const { doc, editor } = await test.open("label.go");
  const pos = doc.lineAt(3).range.end;
  const stub = vs.languages.registerTypeDefinitionProvider(
    { language: "go", scheme: "file" },
    { provideTypeDefinition: () => [new vs.Location(target, new vs.Position(2, 5))] },
  );

  async function ask(member = "") {
    await cmd("editor.action.inlineSuggest.hide");
    const end = doc.lineAt(3).range.end;
    if (!end.isEqual(pos)) {
      await editor.edit((e) => e.delete(new vs.Range(pos, end)));
    }
    await test.focus(editor, pos);
    const start = requests.length;
    await offer(() => cmd("type", { text: "." + member }), "receiver context");
    const answer = () =>
      requests.slice(start).find((r) => r.prompt.includes("return v." + member + "<|fim_suffix|>"));
    await until(answer, "receiver prompt");
    return answer().prompt;
  }

  try {
    assert.match(await ask(), /type Row struct \{ Name string \}/);
    const edit = new vs.WorkspaceEdit();
    edit.replace(
      target,
      new vs.Range(sibling.positionAt(0), sibling.positionAt(declaration.length)),
      declaration.replace("Name", "Title"),
    );
    assert.ok(await vs.workspace.applyEdit(edit));
    assert.match(await ask(), /type Row struct \{ Title string \}/);
    if (test.extension.packageJSON.version === require("../../package.json").version) {
      const append = new vs.WorkspaceEdit();
      append.insert(
        target,
        sibling.lineAt(sibling.lineCount - 1).range.end,
        "\n" +
          "// padding\n".repeat(240) +
          '\nfunc (r Row) Label() string { return "body-marker" }\n' +
          "func (r Row) Lookup(key string) (Reader, error) { return nil, nil }\n" +
          "type Reader interface { Read() string }\n",
      );
      assert.ok(await vs.workspace.applyEdit(append));
      assert.doesNotMatch(await ask(), /Label\(\)|body-marker/);
      await change("goMethodSignatures", true);
      const prompt = await ask();
      assert.match(prompt, /func \(r Row\) Label\(\) string/);
      assert.doesNotMatch(prompt, /body-marker|Lookup/);
      await change("goRelatedTypes", true);
      const expanded = await ask();
      assert.match(expanded, /Lookup\(key string\) \(Reader, error\)/);
      assert.match(expanded, /type Reader interface/);
      assert.doesNotMatch(expanded, /body-marker|return nil, nil/);
      const narrowed = await ask("Lo");
      assert.match(narrowed, /Lookup\(key string\) \(Reader, error\)/);
      assert.match(narrowed, /type Reader interface/);
      assert.doesNotMatch(narrowed, /Label\(\)|body-marker|return nil, nil/);
    }
    await change("exclude", ["**/types.go"]);
    assert.doesNotMatch(await ask(), /types\.go|type Row struct|Label\(\)/);
  } finally {
    stub.dispose();
  }
}

async function manualCompletion(test) {
  const { change, until, state, requests, mock } = test;
  const { doc, editor } = await test.open("label.go");
  await test.focus(editor, doc.lineAt(3).range.end);
  await cmd("type", { text: "." });
  await until(() => state() === "Manual", "manual mode");
  await cmd("openInline.toggle");
  await until(() => state() === "Disabled", "disabled");
  await cmd("type", { text: "N" });
  // Keep a quiet interval for negative assertions on automatic requests.
  await sleep(320);
  assert.equal(requests.length, 0);
  await cmd("openInline.toggle");
  await until(() => state() === "Manual", "reenabled");
  await cmd("type", { text: "a" });
  await sleep(320);
  assert.equal(requests.length, 0);

  for (const [key, value] of Object.entries({
    definitions: false,
    maxTokens: 47,
    temperature: 0.35,
    prefixCharacters: 4,
    suffixCharacters: 2,
    debounceMs: 1800,
    completionCache: false,
    multiline: "singleLine",
    customTemplate: "P{{prefix}}S{{suffix}}M",
    template: "custom",
  }))
    await change(key, value);

  mock.reply = "me\nsecond line";
  const before = test.metrics().offered;
  const manual = performance.now();
  await cmd("openInline.trigger");
  await until(() => requests.length > 0, "manual completion");
  assert.ok(performance.now() - manual < 1500);
  const request = requests.at(-1);
  assert.equal(request.max_tokens, 47);
  assert.equal(request.temperature, 0.35);
  assert.equal(request.prompt, "Pv.NaS\n}\nM");
  await until(() => test.metrics().offered > before && state() === "Manual", "manual offer");
  await test.commit(doc);
  assert.ok(doc.getText().includes("return v.Name\n}"));
  assert.ok(!doc.getText().includes("second line"));
}

async function warmUp(test) {
  const { change, until, requests, state } = test;
  await test.open("sum.go");
  await change("warmUpModel", true);
  const warm = () => requests.filter((r) => r.prompt === "// OpenInline warm-up");
  await until(() => warm().length && state() === "Manual", "synthetic warmup");
  await change("maxTokens", 24);
  await until(() => state() === "Manual", "idle after token limit change");
  assert.equal(warm().length, 1);
  assert.equal(warm()[0].max_tokens, 1);
}

async function debounce(test) {
  const { editor, doc } = await test.open("sum.go");
  await test.focus(editor, doc.lineAt(3).range.end);
  for (const text of ["X", "Y"]) {
    await cmd("type", { text });
    await sleep(180);
    assert.equal(test.requests.length, 0);
  }
  await test.until(() => test.requests.length > 0, "debounced request");
  assert.equal(test.requests.length, 1);
}

async function diagnostics(test) {
  const { change, until, state, requests, mock } = test;
  const { editor, doc } = await test.open("sum.go");
  await test.focus(editor, doc.lineAt(3).range.end);
  mock.hold = true;
  mock.reply = " z";
  await change("timeoutMs", 150);
  await cmd("openInline.trigger");
  await until(() => state() === "Timed out", "request timeout");
  if (config().inspect("resumePartialCompletions")) {
    assert.match(await cmd("openInline.lastCompletion"), /Timed out/);
    await cmd("notifications.clearAll");
  }
  await until(() => mock.closed.has(requests[0]), "timed out request closure");
  mock.hold = false;
  await change("timeoutMs", undefined);
  assert.equal(config().get("timeoutMs"), 3000);
  await change("model", "busy");
  await change("warmUpModel", true);
  await until(() => state() === "HTTP 503", "server busy during warm-up");
  await change("warmUpModel", false);
  await change("model", "smoke");
  await cmd("openInline.check");
  assert.equal(mock.modelLists, 1);
  await until(() => state() === "Manual", "connection recovered");
  await cmd("notifications.clearAll");

  const endpoint = config().get("endpoint");
  await change("endpoint", "https://example.invalid/v1");
  await until(() => state() === "Invalid settings", "blocked endpoint");
  const beforeChecks = requests.length;
  const issue = await cmd("openInline.diagnostics");
  assert.match(issue, /openInline.endpoint.*openInline.allowRemoteEndpoint/);
  assert.doesNotMatch(issue, /example\.invalid/);
  assert.equal(mock.modelLists, 1);
  assert.equal(requests.length, beforeChecks);
  await change("endpoint", endpoint);
  await until(() => state() === "Manual", "recovered endpoint");
  const healthy = await cmd("openInline.diagnostics");
  assert.match(healthy, /GET \/models succeeded/);
  assert.match(healthy, /openInline.model is listed/);
  assert.equal(mock.modelLists, 2);
  assert.equal(requests.length, beforeChecks);
}

async function migration(test) {
  const models = { go: "smoke", python: "other" };
  await test.change("languageModels", models);
  await test.change("markdownModel", "writer");
  const before = await cmd("openInline.diagnostics");
  assert.match(before, /Deprecated setting: openInline.markdownModel/);
  assert.match(before, /OpenInline: Migrate Deprecated Settings/);
  assert.equal(config().inspect("markdownModel").globalValue, "writer");
  await cmd("openInline.migrateDeprecatedSettings");
  assert.equal(config().inspect("markdownModel").globalValue, undefined);
  assert.deepEqual(
    { ...config().inspect("languageModels").globalValue },
    { ...models, markdown: "writer" },
  );
  const after = await cmd("openInline.diagnostics");
  assert.doesNotMatch(after, /Deprecated setting/);
  await cmd("workbench.action.closePanel");
}

async function resumePartial(test) {
  const { open, mock, requests, metrics, focus, offer, until } = test;
  const { editor, doc } = await open("sum.go");
  mock.reply = "bytes + extra";
  await focus(editor, doc.lineAt(3).range.end);
  await cmd("type", { text: " " });
  const ask = async () => {
    await offer(() => cmd("openInline.trigger"), "partial completion");
    await cmd("editor.action.inlineSuggest.hide");
  };
  const before = metrics();
  const original = doc.lineAt(3).text;
  await offer(() => cmd("openInline.trigger"), "long completion");
  await test.commit(doc, true);
  const added = doc.lineAt(3).text.slice(original.length);
  await cmd("editor.action.inlineSuggest.hide");
  assert.ok(added.length > 1 && mock.reply.startsWith(added));
  await until(() => metrics().prefixEdits === before.prefixEdits + 1, "prefix match");
  await ask();
  const pos = editor.selection.active;
  const count = requests.length;
  await focus(editor, new vs.Position(0, 0));
  await focus(editor, pos);
  await ask();
  assert.equal(requests.length, count);
  assert.match(await cmd("openInline.lastCompletion"), /Offered.*Cached suggestion/);
  await cmd("notifications.clearAll");
  await cmd("type", { text: "x" });
  await cmd("deleteLeft");
  await ask();
  assert.equal(requests.length, count);
  assert.equal(metrics().accepted, before.accepted);
  await cmd("openInline.trigger");
  await test.commit(doc);
  assert.match(doc.lineAt(3).text, /return a \+ bytes \+ extra$/);
  assert.equal(requests.length, count);

  // Request another suggestion far enough away to shift the read window.
  // A plain cursor move would leave the original window in place.
  const earlier = "package demo\nfunc First() int { return ";
  const prefix = earlier + "\n}\n" + "// padding\n".repeat(950) + "func Last() int { return ";
  const large = await open("resume_large.go", prefix + "\n}\n");
  await focus(large.editor, large.doc.positionAt(prefix.length));
  mock.reply = "subtotalAmount + tax";
  await ask();
  await cmd("type", { text: "subtotalAmount" });
  await ask();
  const partial = large.editor.selection.active;
  const beforeMove = requests.length;
  await focus(large.editor, large.doc.positionAt(earlier.length));
  mock.reply = "42";
  await ask();
  const afterMove = requests.length;
  assert.equal(afterMove, beforeMove + 1);
  await focus(large.editor, partial);
  await ask();
  assert.equal(requests.length, afterMove);
  await cmd("openInline.trigger");
  await test.commit(large.doc);
  assert.ok(large.doc.getText().includes("return subtotalAmount + tax"));
  assert.equal(requests.length, afterMove);

  const duplicate = await open("repeat.go");
  const line = duplicate.doc.getText().indexOf("\n\n\tdrawFrame()");
  assert.ok(line > 0);
  await focus(duplicate.editor, duplicate.doc.positionAt(line));
  mock.reply = "drawFrame()";
  const prior = metrics().suppressed;
  await cmd("openInline.trigger");
  await until(() => metrics().suppressed > prior, "suppress repeated statement");
  const details = await cmd("openInline.lastCompletion");
  assert.match(details, /No insertion.*Overlap/);
  assert.doesNotMatch(details, /drawFrame|repeat\.go|smoke/);
  await cmd("notifications.clearAll");
}

async function editorRevisit(test) {
  const { requests, offer, focus, metrics, change } = test;
  const prefix =
    "package demo\n" + "// padding\n".repeat(950) + "func Sum(a,b int) int {\n\treturn ";
  const first = await test.open("revisit.go", prefix + "\n}\n");
  const second = await test.open("revisit_test.go", "package demo\n");
  async function ask(offset) {
    const editor = await vs.window.showTextDocument(first.doc, { preview: false });
    await focus(editor, first.doc.positionAt(offset));
    await offer(() => cmd("openInline.trigger"), "offer on revisit");
    await cmd("editor.action.inlineSuggest.hide");
  }
  // Force a new suggestion after moving the bounded read across a line.
  // Returning resets the reader, but must preserve that suggestion's anchor.
  await ask(prefix.length);
  const typed = "a + a + a +";
  await cmd("type", { text: typed });
  const cursor = prefix.length + typed.length;
  await ask(cursor);
  const issued = requests.length,
    hits = metrics().cache;
  await vs.window.showTextDocument(second.doc, { preview: false });
  await ask(cursor);
  assert.equal(requests.length, issued);
  assert.equal(metrics().cache, hits + 1);
  await vs.window.showTextDocument(second.doc, { preview: false });
  await change("model", "replacement");
  await ask(cursor);
  assert.equal(requests.length, issued + 1);
  assert.equal(requests.at(-1).model, "replacement");
}

async function dashboard(test) {
  const { change, metrics, until } = test;
  await test.open("sum.go");
  await cmd("workbench.action.closeSidebar");
  await cmd("workbench.action.closePanel");
  await cmd("openInline.stats");
  await until(
    () =>
      vs.window.tabGroups.all.some((g) => g.tabs.some((t) => t.label === "OpenInline Performance")),
    "dashboard tab",
  );
  await mark("dashboard");
  await until(() => marked("captured"), "dashboard capture");
  await change("metrics", false);
  await until(() => metrics() === undefined, "metrics disabled");
  await change("metrics", true);
  await until(() => metrics()?.calls === 0 && metrics().accepted === 0, "metrics reset");
}

module.exports = {
  editorRevisit,
  resumePartial,
  definitions,
  manualCompletion,
  warmUp,
  debounce,
  diagnostics,
  migration,
  dashboard,
};
