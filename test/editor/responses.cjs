const vs = require("vscode");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { setTimeout: sleep } = require("node:timers/promises");
const cmd = (name, ...args) => vs.commands.executeCommand(name, ...args);
async function until(check, label) {
  for (let i = 0; i < 1000; i++) {
    if (check()) return;
    await sleep(10);
  }
  throw Error(label);
}

exports.run = async () => {
  const folder = vs.workspace.workspaceFolders[0].uri.fsPath;
  const mark = (name) => fs.writeFileSync(path.join(folder, name), "ok");
  const wait = (name) => until(() => fs.existsSync(path.join(folder, name)), name);
  const cfg = vs.workspace.getConfiguration("openInline");
  const set = (key, value) => cfg.update(key, value, vs.ConfigurationTarget.Global);
  for (const [key, value] of Object.entries({
    autoTrigger: false,
    apiMode: "responses",
    allowRemoteEndpoint: true,
    endpoint: "https://api.openai.com/v1",
    markdown: true,
    definitions: false,
    timeoutMs: 8000,
    warmUpModel: false,
  }))
    await set(key, value);
  const ext = vs.extensions.getExtension("nick-rose-gh.openinline");
  const api = await ext.activate();
  const count = (key) => Number(api.metrics().match(new RegExp("\\b" + key + " (\\d+)"))?.[1] || 0);
  mark("ready");
  await wait("focused");
  mark("key-prompt");
  await cmd("openInline.setKey");

  for (const model of ["gpt-6-luna", "gpt-6.1-terra"]) {
    await set("model", model);
    for (const lang of ["go", "md"]) {
      const name = model + "-" + lang;
      const left =
        lang === "go"
          ? "package demo\n\nfunc Sum(a, b int) int {\n\treturn a +"
          : "# Planning\n\nMira owns the draft. Luis will review it.\n\n- Draft owner: ";
      const right = lang === "go" ? "\n}\n" : "\n- Reviewer: Luis\n";
      const uri = vs.Uri.file(path.join(folder, model + "." + lang));
      await vs.workspace.fs.writeFile(uri, Buffer.from(left + right));
      const doc = await vs.workspace.openTextDocument(uri);
      const editor = await vs.window.showTextDocument(doc);
      const cursor = doc.positionAt(left.length);
      editor.selection = new vs.Selection(cursor, cursor);
      await cmd("workbench.action.focusActiveEditorGroup");
      await sleep(250);
      // Mismatching typing must cancel a pending generation and preserve the user's edit.
      const baseline = count("abortedBeforeText") + count("abortedAfterText");
      const fresh = count("fresh");
      void cmd("openInline.trigger");
      await until(() => count("fresh") > fresh, "Request never started: " + name);
      await sleep(100);
      const typedAt = Date.now();
      await cmd("type", { text: "X" });
      await until(
        () => count("abortedBeforeText") + count("abortedAfterText") > baseline,
        "Request remained active: " + name,
      );
      const abortMs = Date.now() - typedAt;
      assert.equal(doc.getText(), left + "X" + right);
      await cmd("undo");
      assert.equal(doc.getText(), left + right);
      editor.selection = new vs.Selection(cursor, cursor);
      await sleep(200);
      const first = count("generatedChars"),
        accepted = count("accepted");
      const start = Date.now();
      mark(name);
      void cmd("openInline.trigger");
      await until(
        () => count("generatedChars") > first,
        "No streamed text: " + name + " " + api.status(),
      );
      const firstMs = Date.now() - start;
      await wait(name + "-visible");
      await until(() => count("accepted") > accepted, "Tab did not accept: " + name);
      const content = doc.getText();
      assert.ok(content.startsWith(left) && content.endsWith(right));
      const insertion = content.slice(left.length, content.length - right.length);
      assert.ok(insertion.trim());
      const visibleMs =
        Number(fs.readFileSync(path.join(folder, name + "-visible"), "utf8")) - start;
      console.log(
        "RESPONSES-PILOT",
        JSON.stringify({ model, lang, firstMs, visibleMs, abortMs, insertion }),
      );
      await cmd("undo");
      assert.equal(doc.getText(), left + right);
      // Give the model a longer insertion so typing can interrupt a real text stream.
      const longer =
        lang === "go"
          ? 'package demo\n\n// Months lists all twelve months in calendar order.\nvar Months = []string{"January", '
          : "# Installation\n\nA clean setup requires downloading the archive, verifying its checksum, extracting its files and adding the executable to PATH.\n\nTo install the tool from scratch, ";
      const suffix = lang === "go" ? "}\n" : "\n";
      await editor.edit((edit) =>
        edit.replace(
          new vs.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)),
          longer + suffix,
        ),
      );
      const at = doc.positionAt(longer.length);
      editor.selection = new vs.Selection(at, at);
      await sleep(200);
      const chars = count("generatedChars"),
        after = count("abortedAfterText"),
        network = count("networkMs");
      void cmd("openInline.trigger");
      await until(() => count("generatedChars") > chars, "No text in longer stream: " + name);
      const editStart = Date.now();
      await cmd("type", { text: "X" });
      await until(() => count("networkMs") > network, "No stream outcome: " + name);
      assert.equal(doc.getText(), longer + "X" + suffix);
      console.log(
        "RESPONSES-MIDSTREAM",
        JSON.stringify({
          model,
          lang,
          aborted: count("abortedAfterText") > after,
          ms: Date.now() - editStart,
        }),
      );
      mark(name + "-tested");
    }
  }
  await wait("pilot-finished");
  mark("passed");
};
