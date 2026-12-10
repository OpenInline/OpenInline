const vs = require("vscode");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");
const { writeFile } = require("node:fs/promises");

const cmd = (id, ...args) => vs.commands.executeCommand(id, ...args);
async function until(check, label) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await sleep(40);
  }
  throw Error("Timed out waiting for " + label);
}

exports.run = async () => {
  const folder = vs.workspace.workspaceFolders[0].uri;
  const requests = [];
  let reply = " b",
    hold = false,
    closed = 0;
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    const request = JSON.parse(body);
    requests.push(request);
    res.on("close", () => closed++);
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write("data: " + JSON.stringify({ choices: [{ text: reply }] }) + "\n\n");
    if (!hold) res.end("data: [DONE]\n\n");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const cfg = vs.workspace.getConfiguration("goLocalFim");
    await cfg.update("endpoint", "http://127.0.0.1:" + server.address().port + "/v1", true);
    const doc = await vs.workspace.openTextDocument(vs.Uri.joinPath(folder, "sum.go"));
    const editor = await vs.window.showTextDocument(doc);
    const extension = vs.extensions.getExtension("nick-rose-gh.go-local-fim");
    await extension.activate();
    assert.ok(extension.isActive);
    assert.ok(extension.extensionPath.includes("nick-rose-gh.go-local-fim-"));
    const original = doc.getText();
    const pos = doc.lineAt(3).range.end;
    const move = (p) => {
      editor.selection = new vs.Selection(p, p);
    };
    await cmd("workbench.action.closeAuxiliaryBar");
    move(pos);
    {
      await writeFile(vs.Uri.joinPath(folder, "ready").fsPath, "ok");
      for (
        let i = 0;
        i < 400 && !require("node:fs").existsSync(vs.Uri.joinPath(folder, "focused").fsPath);
        i++
      )
        await sleep(100);
    }
    await cmd("workbench.action.focusActiveEditorGroup");
    await sleep(700);
    async function typeLast() {
      move(pos);
      await sleep(100);
      await cmd("deleteLeft");
      await cmd("type", { text: "+" });
    }
    await typeLast();
    await until(
      () => requests.some((r) => r.prompt.includes("return a +<|fim_suffix|>")),
      "completion at cursor",
    );
    await sleep(250);
    await cmd("workbench.action.focusActiveEditorGroup");
    await sleep(150);
    assert.match(extension.exports.metrics(), /offered [1-9]/);
    await writeFile(vs.Uri.joinPath(folder, "tab").fsPath, "ok");

    await until(() => doc.getText().includes("return a + b\n"), "inline acceptance");
    await until(
      () => extension.exports.metrics().includes("acceptedChars 2"),
      "acceptance counter",
    );
    await cmd("undo");
    await until(() => doc.getText() === original, "undo");
    // A deliberately long result exercises VS Code's real partial-accept path.
    await cmd("editor.action.inlineSuggest.hide");
    reply = " b + a";
    await cfg.update("context", "compact", true);
    await typeLast();
    await sleep(300);
    await cmd("editor.action.inlineSuggest.acceptNextWord");
    const partial = doc.lineAt(3).text;
    assert.ok(
      partial.startsWith("\treturn a + ") && partial.length < "\treturn a + b + a".length,
      JSON.stringify(partial),
    );
    await cmd("undo");
    await until(() => doc.getText() === original, "undo partial edit");
    await cmd("editor.action.inlineSuggest.hide");
    hold = true;
    await cfg.update("context", "balanced", true);
    const before = requests.length;
    await typeLast();
    await until(() => requests.length > before, "pending stream");
    move(new vs.Position(0, 0));
    await until(() => closed >= before + 1, "aborted stream");
    await cmd("editor.action.inlineSuggest.commit");
    assert.equal(doc.getText(), original);
    assert.ok(
      requests.every((r) => r.model === "smoke" && r.stream && !r.prompt.includes("<|file_sep|>")),
    );
    hold = false;
    reply = "Name";
    await checkContext(folder, editor, requests, cfg);
    await writeFile(vs.Uri.joinPath(folder, "passed").fsPath, "ok");
    console.log("VSIX passed: activate, suggest, accept, undo, partial accept, move and abort.");
  } finally {
    server.closeAllConnections();
    server.close();
  }
};

// A deterministic language provider exercises the public gopls integration
// boundary without toolchain downloads or a second editor pane.
async function checkContext(folder, editor, requests, cfg) {
  const uri = vs.Uri.joinPath(folder, "types.go");
  const declaration = "package smoke\n\ntype Row struct { Name string }\n";
  await writeFile(uri.fsPath, declaration);
  const sibling = await vs.workspace.openTextDocument(uri);
  const stub = vs.languages.registerTypeDefinitionProvider(
    { language: "go", scheme: "file" },
    {
      provideTypeDefinition: () => [new vs.Location(uri, new vs.Position(2, 5))],
    },
  );
  try {
    await cfg.update("lookupMs", 200, true);
    const doc = editor.document;
    const source = "package smoke\n\nfunc Label(v Row) string {\n\treturn v\n}\n";
    await editor.edit((e) =>
      e.replace(new vs.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), source),
    );
    const pos = doc.lineAt(3).range.end;
    async function ask() {
      await cmd("editor.action.inlineSuggest.hide");
      if (doc.lineAt(3).text.endsWith(".")) {
        await editor.edit((e) => e.delete(new vs.Range(pos, pos.translate(0, 1))));
      }
      editor.selection = new vs.Selection(pos, pos);
      await sleep(250);
      const start = requests.length;
      await cmd("type", { text: "." });
      const answer = () =>
        requests.slice(start).find((r) => r.prompt.includes("return v.<|fim_suffix|>"));
      await until(answer, "receiver context");
      return answer().prompt;
    }
    assert.match(await ask(), /type Row struct \{ Name string \}/);
    const edit = new vs.WorkspaceEdit();
    edit.replace(
      uri,
      new vs.Range(sibling.positionAt(0), sibling.positionAt(declaration.length)),
      declaration.replace("Name", "Title"),
    );
    assert.ok(await vs.workspace.applyEdit(edit));
    assert.match(await ask(), /type Row struct \{ Title string \}/);
    await cfg.update("exclude", ["**/types.go"], true);
    assert.doesNotMatch(await ask(), /types\.go|type Row struct/);
  } finally {
    stub.dispose();
  }
}
