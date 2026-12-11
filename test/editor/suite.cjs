const goSamples = require("./go-samples.cjs");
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
  let modelLists = 0,
    typing = false,
    lastRequest = 0;
  const server = createServer(async (req, res) => {
    if (req.url === "/v1/models") {
      modelLists++;
      res.end(JSON.stringify({ data: [{ id: "smoke" }] }));
      return;
    }
    let body = "";
    for await (const part of req) body += part;
    const request = JSON.parse(body);
    requests.push(request);
    res.on("close", () => closed++);
    if (request.model === "busy") {
      res.writeHead(503).end();
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (typing) {
      lastRequest = performance.now();
      const text = request.prompt.includes("return va<|fim_suffix|>") ? "lue" : "alue";
      res.write("data: " + JSON.stringify({ choices: [{ text }] }) + "\n\n");
      await sleep(300);
      res.end("data: [DONE]\n\n");
      return;
    }
    res.write("data: " + JSON.stringify({ choices: [{ text: reply }] }) + "\n\n");
    if (!hold) res.end("data: [DONE]\n\n");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const cfg = vs.workspace.getConfiguration("openInline");
    const live = process.env.OPENINLINE_LIVE_PORT;
    if (live) assert.match(live, /^[1-9][0-9]{0,4}$/);
    await cfg.update(
      "endpoint",
      "http://127.0.0.1:" + (live || server.address().port) + "/v1",
      true,
    );
    if (live) await cfg.update("model", process.env.OPENINLINE_LIVE_MODEL || "coder", true);
    const doc = await vs.workspace.openTextDocument(vs.Uri.joinPath(folder, "sum.go"));
    const editor = await vs.window.showTextDocument(doc);
    const { publisher, name } = require("../../package.json");
    const id = publisher + "." + name;
    const extension = vs.extensions.getExtension(id);
    assert.ok(extension, "Missing installed extension " + id);
    await extension.activate();
    assert.ok(extension.isActive);
    assert.ok(extension.extensionPath.includes(id.toLowerCase() + "-"));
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
    if (live)
      await until(() => /offered [1-9]/.test(extension.exports.metrics()), "live model offer");
    else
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
    if (live) {
      console.log("Live model passed visible suggestion, Tab acceptance and undo.");
      // Undo can schedule a suggestion while these two settings are being switched.
      await cfg.update("enabled", false, true);
      await until(() => extension.exports.status() === "Disabled", "pause before endpoint change");
      await cfg.update("endpoint", "http://127.0.0.1:" + server.address().port + "/v1", true);
      await cfg.update("model", "smoke", true);
      await cfg.update("enabled", true, true);
    }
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
    assert.equal(extension.exports.status(), "Generating");
    const timeouts = () => extension.exports.metrics().match(/\btimeouts (\d+)/)?.[1];
    const priorTimeouts = timeouts();
    move(new vs.Position(0, 0));
    await until(() => closed >= before + 1, "aborted stream");
    assert.equal(timeouts(), priorTimeouts, "moving the cursor should cancel before timeout");
    await cmd("editor.action.inlineSuggest.commit");
    assert.equal(doc.getText(), original);
    assert.ok(
      requests.every((r) => r.model === "smoke" && r.stream && !r.prompt.includes("<|file_sep|>")),
    );
    hold = false;
    reply = "Name";
    await checkContext(folder, editor, requests, cfg);
    const state = extension.exports.status;
    const change = async (key, value) => {
      await cfg.update(key, value, true);
      await sleep(80);
    };
    await cmd("editor.action.inlineSuggest.hide");
    await change("autoTrigger", false);
    await until(() => state() === "Manual", "manual mode");
    await cmd("openInline.toggle");
    await until(() => state() === "Disabled", "disabled");
    const start = requests.length;
    await cmd("type", { text: "N" });
    await sleep(320);
    assert.equal(requests.length, start);
    await cmd("openInline.toggle");
    await until(() => state() === "Manual", "reenabled");
    await cmd("type", { text: "a" });
    await sleep(320);
    assert.equal(requests.length, start);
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
    reply = "me\nsecond line";
    const manual = Date.now();
    await cmd("openInline.trigger");
    await until(() => requests.length > start, "manual completion");
    assert.ok(Date.now() - manual < 1500);
    const request = requests.at(-1);
    assert.equal(request.max_tokens, 47);
    assert.equal(request.temperature, 0.35);
    assert.equal(request.prompt, "Pv.NaS\n}\nM");
    await sleep(250);
    await cmd("editor.action.inlineSuggest.commit");
    await until(() => doc.getText().includes("return v.Name\n}"), "single line commit");
    assert.ok(!doc.getText().includes("second line"));
    await change("template", "qwen");
    await change("warmUpModel", true);
    await until(
      () => requests.some((r) => r.prompt === "// OpenInline warm-up"),
      "synthetic warmup",
    );
    await change("maxTokens", 24);
    const warm = requests.filter((r) => r.prompt === "// OpenInline warm-up");
    assert.equal(warm.length, 1);
    assert.equal(warm[0].max_tokens, 1);
    await change("warmUpModel", false);
    await change("autoTrigger", true);
    await change("debounceMs", 450);
    const prior = requests.length;
    await cmd("type", { text: "X" });
    await sleep(180);
    assert.equal(requests.length, prior);
    await cmd("type", { text: "Y" });
    await sleep(180);
    assert.equal(requests.length, prior);
    await until(() => requests.length > prior, "debounced request");
    assert.equal(requests.length, prior + 1);
    await cmd("editor.action.inlineSuggest.hide");
    await change("autoTrigger", false);
    hold = true;
    reply = " z";
    await change("timeoutMs", 150);
    await cmd("openInline.trigger");
    await until(() => state() === "Timed out", "timed out");
    hold = false;
    await change("timeoutMs", undefined);
    assert.equal(vs.workspace.getConfiguration("openInline").get("timeoutMs"), 3000);
    await change("model", "busy");
    await change("warmUpModel", true);
    await until(() => state() === "HTTP 503", "server busy during warm-up");
    await change("warmUpModel", false);
    await change("model", "smoke");
    await cmd("openInline.check");
    assert.equal(modelLists, 1);
    await until(() => state() === "Manual", "connection recovered");
    await cmd("notifications.clearAll");
    await change("endpoint", "https://example.invalid/v1");
    assert.equal(state(), "Invalid settings");
    const beforeChecks = requests.length;
    const issue = await cmd("openInline.diagnostics");
    assert.match(issue, /openInline.endpoint.*openInline.allowRemoteEndpoint/);
    assert.doesNotMatch(issue, /example\.invalid/);
    assert.equal(modelLists, 1);
    assert.equal(requests.length, beforeChecks);
    await change("endpoint", "http://127.0.0.1:" + server.address().port + "/v1");
    assert.equal(state(), "Manual");
    const healthy = await cmd("openInline.diagnostics");
    assert.match(healthy, /GET \/models succeeded/);
    assert.match(healthy, /openInline.model is listed/);
    assert.equal(modelLists, 2);
    assert.equal(requests.length, beforeChecks);
    reply = "";
    await change("autoTrigger", true);
    await editor.edit((e) =>
      e.delete(new vs.Range(doc.lineAt(3).range.end.translate(0, -2), doc.lineAt(3).range.end)),
    );
    await cmd("workbench.action.closeSidebar");
    await cmd("openInline.stats");
    await until(
      () =>
        vs.window.tabGroups.all.some((g) =>
          g.tabs.some((t) => t.label === "OpenInline Performance"),
        ),
      "dashboard tab",
    );
    await writeFile(vs.Uri.joinPath(folder, "dashboard").fsPath, "ok");
    await until(
      () => require("node:fs").existsSync(vs.Uri.joinPath(folder, "captured").fsPath),
      "dashboard capture",
    );
    await change("metrics", false);
    assert.equal(extension.exports.metrics(), "off");
    await change("metrics", true);
    assert.match(extension.exports.metrics(), /^calls 0 .*accepted 0 /);
    await change("autoTrigger", false);
    await change("multiline", "auto");
    await change("definitions", true);
    await change("prefixCharacters", 0);
    await change("suffixCharacters", 0);
    await change("debounceMs", 0);
    await change("completionCache", true);
    await cmd("workbench.action.focusFirstEditorGroup");
    async function sample(name, language, source, response, expected) {
      const [left, right] = source.split("|");
      const path = vs.Uri.joinPath(folder, name);
      if (!Object.hasOwn(goSamples, name)) await writeFile(path.fsPath, left + right);
      const doc = await vs.workspace.openTextDocument(path);
      assert.equal(doc.languageId, language);
      const ed = await vs.window.showTextDocument(doc);
      const pos = doc.positionAt(left.length);
      ed.selection = new vs.Selection(pos, pos);
      await cmd("workbench.action.focusActiveEditorGroup");
      await until(
        () => vs.window.activeTextEditor === ed && ed.selection.active.isEqual(pos),
        name + " focus",
      );
      await sleep(110);
      const offers = () => Number(/\boffered (\d+)/.exec(extension.exports.metrics())[1]);
      const priorOffers = offers();
      const before = requests.length;
      reply = response;
      await cmd("openInline.trigger");
      if (expected === undefined) {
        await sleep(200);
        assert.equal(requests.length, before, name);
        return;
      }
      await until(() => requests.length > before, name + " request");
      if (expected === null) {
        await until(() => state() === "Manual", name + " finished");
        assert.equal(offers(), priorOffers, name);
        assert.equal(doc.getText(), left + right, name);
        return;
      }
      await until(() => offers() > priorOffers, name + " offer");
      assert.ok(!requests.at(-1).prompt.includes("<|file_sep|>"));
      await sleep(200);
      await cmd("editor.action.inlineSuggest.commit");
      await until(() => doc.getText() === left + expected + right, name + " insert");
      await cmd("undo");
      await until(() => doc.getText() === left + right, name + " undo");
      await cmd("editor.action.inlineSuggest.hide");
    }
    // Exercise the native inline picker and real Tab against the same two guards.
    // Removing the upper check makes i == len(xs) reach the indexing expression.
    if (process.env.OPENINLINE_EDITOR_BENCH !== "1") {
      await change("completionCache", false);
      const [left, right] = goSamples["bounds.go"].split("|");
      const doc = await vs.workspace.openTextDocument(vs.Uri.joinPath(folder, "bounds.go"));
      const ed = await vs.window.showTextDocument(doc);
      const pos = doc.positionAt(left.length);
      const first = "if i < 0 {\n\t\treturn -1\n\t}";
      const both = first + "\n\tif i >= len(xs) {\n\t\treturn -2\n\t}";
      const accepted = () => Number(/\bacceptedChars (\d+)/.exec(extension.exports.metrics())[1]);
      for (const choice of ["full", "first", "automatic"]) {
        const automatic = choice === "automatic";
        if (automatic) await change("autoTrigger", true);
        ed.selection = new vs.Selection(pos, pos);
        await cmd("workbench.action.focusActiveEditorGroup");
        await sleep(150);
        const before = requests.length;
        const chars = accepted();
        if (automatic) {
          reply = both.slice(1);
          await cmd("type", { text: "i" });
        } else {
          reply = both;
          await cmd("openInline.trigger");
        }
        await until(() => requests.length > before, "bounds request " + choice);
        await sleep(200);
        // A refetch while selecting the alternative must reuse this offer.
        reply = "unexpectedSecondRequest";
        const expected = choice === "full" ? both : first;
        await writeFile(vs.Uri.joinPath(folder, "bounds-" + choice).fsPath, "ok");
        await until(() => doc.getText() === left + expected + right, "Tab accepting " + choice);
        await until(
          () => accepted() === chars + expected.length - (automatic ? 1 : 0),
          choice + " accepted length",
        );
        assert.equal(
          requests.slice(before).filter((request) => request.prompt === requests[before].prompt)
            .length,
          1,
          "cycling the offered choices",
        );
        if (automatic) await change("autoTrigger", false);
        await cmd("undo");
        await until(
          () => doc.getText() === left + (automatic ? "i" : "") + right,
          "undo bounds edit",
        );
        await cmd("editor.action.inlineSuggest.hide");
      }
      await change("completionCache", true);
      console.log("Go guard picker passed full Tab, first guard, automatic cycling and undo.");
    }
    if (process.env.OPENINLINE_EDITOR_BENCH === "1") {
      // Keep the response open while the user types into a matching preview.
      // Record scheduler-dependent reuse without making CI depend on timings.
      const uri = vs.Uri.joinPath(folder, "typing.go");
      const prefix =
        "package demo\n" + "// context\n".repeat(35000) + "func F(value int) int {\n\treturn ";
      await writeFile(uri.fsPath, prefix + "\n}\n");
      const file = await vs.workspace.openTextDocument(uri);
      const ed = await vs.window.showTextDocument(file);
      const pos = file.positionAt(prefix.length);
      await cmd("workbench.action.focusActiveEditorGroup");
      await change("definitions", false);
      await change("autoTrigger", true);
      await sleep(300);
      const rows = [];
      for (const [delay, pause] of [
        [0, 25],
        [20, 35],
        [50, 65],
        [150, 100],
      ]) {
        await change("debounceMs", delay);
        ed.selection = new vs.Selection(pos, pos);
        await sleep(200);
        const first = requests.length;
        typing = true;
        await cmd("type", { text: "v" });
        await until(() => requests.length > first, "typing benchmark request");
        await sleep(pause);
        const start = lastRequest;
        const offers = () => Number(/\boffered (\d+)/.exec(extension.exports.metrics())[1]);
        const previous = offers();
        const typedAt = performance.now();
        await cmd("type", { text: "a" });
        for (let i = 0; i < 250 && offers() === previous; i++) await sleep(8);
        assert.ok(offers() > previous, "missing typed-through suggestion");
        const offeredAfterMs = Math.round(performance.now() - typedAt);
        await sleep(120);
        await cmd("editor.action.inlineSuggest.commit");
        await until(() => file.getText().startsWith(prefix + "value\n"), "typed-through insertion");
        rows.push({
          debounceMs: delay,
          pauseMs: pause,
          offeredAfterMs,
          requests: requests.length - first,
          firstToLastRequestMs: Math.round(lastRequest - start),
        });
        typing = false;
        await cmd("editor.action.inlineSuggest.hide");
        await ed.edit((e) => e.delete(new vs.Range(pos, pos.translate(0, 5))));
        await sleep(200 + delay);
      }
      await change("autoTrigger", false);
      await change("debounceMs", 0);
      await change("definitions", true);
      console.log("Typing benchmark", JSON.stringify(rows));
    }
    if (extension.packageJSON.version !== "0.1.0") {
      await sample("length.go", "go", goSamples["length.go"], "items)\n}", "items");
      await sample(
        "block.go",
        "go",
        goSamples["block.go"],
        "work()\n}\n\nfunc extra() {\n}",
        "work()\n}",
      );
    }
    // The benchmark can also run against either released 0.1.x package.
    const legacy = ["0.1.0", "0.1.1"].includes(extension.packageJSON.version);
    if (!legacy) {
      await change("multiline", "adaptive");
      await sample("adaptive.go", "go", goSamples["adaptive.go"], "s)\n\textra()", "s)");
      await change("multiline", "auto");
    }
    await sample("repeat.go", "go", goSamples["repeat.go"], "drawFrame()\n}", null);
    await sample(
      "nested.go",
      "go",
      "package demo\nfunc f(){\n\tprintln(len(|))\n}",
      "string(getBytes())",
      "string(getBytes())",
    );
    const trace = "if debug {\n\t\tlog.Start()\n\t}";
    await sample(
      "trace.go",
      "go",
      "package demo\nfunc f(){\n\t|\n\tif debug {\n\t\tlog.End()\n\t}\n}",
      trace,
      trace,
    );
    const guard = "// Leave the canvas blank.\n\tif brush == 0 {\n\t\treturn\n\t}";
    await sample("guard.go", "go", goSamples["guard.go"], guard + "\n\n\t" + guard, null);
    await sample(
      "partial.go",
      "go",
      goSamples["partial.go"],
      "intFrame() {\n\tdrawFrame()\n}",
      null,
    );
    await sample("off.md", "markdown", "See the |", "guide.");
    assert.equal(state(), "Markdown off");
    await change("code", false);
    await sample("length.go", "go", goSamples["length.go"], "items)");
    assert.equal(state(), "Code off");
    await change("maxTokens", 73);
    await change("multiline", "multiline");
    await change("markdown", true);
    await sample("intro.md", "markdown", "Read the |", "guide. Next sentence.", "guide.");
    assert.equal(requests.at(-1).max_tokens, 24);
    assert.equal(requests.at(-1).model, "smoke");
    await sample("outline.md", "markdown", "## Field notes\n\n## |", "Field notes", null);
    await sample("recap.md", "markdown", "Bring |\n\nBring a compass.", "a compass.", null);
    await sample(
      "review.md",
      "markdown",
      "Ask |",
      "Dr. Kim for details. Next.",
      "Dr. Kim for details.",
    );
    await change("markdownModel", " writer ");
    await change("markdownMaxTokens", 12);
    await sample("notes.markdown", "markdown", "## Wed|\n", "nesday\n## Thursday", "nesday");
    assert.equal(requests.at(-1).max_tokens, 12);
    assert.equal(requests.at(-1).model, "writer");
    await change("markdownModel", "   ");
    await sample("fallback.md", "markdown", "Check the |", "notes.", "notes.");
    assert.equal(requests.at(-1).model, "smoke");
    await change("markdownModel", "writer");
    await change("exclude", ["**/private.md"]);
    await sample("private.md", "markdown", "Secret: |", "private");
    await change("exclude", []);
    await change("multiline", "auto");
    await sample("before.ts", "typescript", "const n = 1 +|;", "2");
    await change("additionalLanguages", true);
    await sample("off.ts", "typescript", "const n = 1 +|;", "2");
    assert.equal(state(), "Code off");
    await change("code", true);
    await sample("notify.ts", "typescript", "  |\n\n  notify(reader);", "notify(reader);", null);
    await sample(
      "flush.py",
      "python",
      "if ready:\n    flush()\n\n|",
      "if ready:\n    flush()",
      null,
    );
    await sample(
      "index.ts",
      "typescript",
      "const email = user.|;",
      "email;\nconst x = 2;",
      "email",
    );
    assert.equal(requests.at(-1).model, "smoke");
    await sample("app.js", "javascript", "const file = path.|(p);", "basename(other)", "basename");
    await sample(
      "main.py",
      "python",
      "def f(xs):\n    |\n    return xs\n",
      "   for x in xs:\n        print(x)\n    return xs",
      "for x in xs:\n        print(x)",
    );
    await sample(
      "Demo.java",
      "java",
      "class Demo { int x = Math.|(a, b); }",
      "max(a, b);\n static int bad()",
      "max",
    );
    if (!legacy) {
      await sample(
        "join.py",
        "python",
        'def csv(values):\n    return ",".|(values)\n',
        "join(str(value) for value in values)",
        "join",
      );
    }
    await sample("view.tsx", "typescriptreact", "const title = <h1>{user.|}</h1>;", "name", "name");
    await sample("card.jsx", "javascriptreact", "const body = <p>{item.|}</p>;", "text", "text");
    await sample("before.css", "css", "a { color: |; }", "red");
    await change("genericLanguages", ["css", "markdown"]);
    await change("markdown", false);
    await sample("disabled.md", "markdown", "See |", "above.");
    await sample("styles.css", "css", "a { color: |; }", "red", "red");
    await change("exclude", ["**/skip.py"]);
    await sample("skip.py", "python", "x = |", "1");
    hold = true;
    const blocked = requests.length;

    await sleep(200);
    const pendingPath = vs.Uri.joinPath(folder, "pending.js");
    await writeFile(pendingPath.fsPath, "let n = ");
    const pendingEditor = await vs.window.showTextDocument(
      await vs.workspace.openTextDocument(pendingPath),
    );
    const end = pendingEditor.document.lineAt(0).range.end;
    pendingEditor.selection = new vs.Selection(end, end);
    await sleep(130);
    reply = "42";
    void cmd("openInline.trigger");
    await until(() => requests.length > blocked, "pending JavaScript stream");
    await change("additionalLanguages", false);
    await until(() => closed >= blocked + 1, "toggle abort");
    await cmd("editor.action.inlineSuggest.commit");
    assert.equal(pendingEditor.document.getText(), "let n = ");
    hold = false;
    await sample("after.js", "javascript", "const n = 1 +|;", "2");
    await sample("after.css", "css", "a { color: |; }", "red");
    await sample("after.go", "go", goSamples["after.go"], " b", " b");
    assert.equal(requests.at(-1).max_tokens, 73);
    assert.equal(requests.at(-1).model, "smoke");
    if (
      extension.packageJSON.contributes.commands.some(
        (c) => c.command === "openInline.completeWithInstructions",
      )
    ) {
      const project = vs.Uri.joinPath(folder, ".openinline.json");
      await writeFile(project.fsPath, '{ "markdown": {  } }');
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
      const guided = async (file, source, convention, instruction, answer, example) => {
        const uri = vs.Uri.joinPath(folder, file);
        await writeFile(uri.fsPath, source);
        const doc = await vs.workspace.openTextDocument(uri);
        const ed = await vs.window.showTextDocument(doc);
        const pos = doc.positionAt(source.length);
        ed.selection = new vs.Selection(pos, pos);
        await sleep(200);
        const input = async (command, text, suffix = "") => {
          await writeFile(
            vs.Uri.joinPath(folder, "guide-" + file + "-" + command + suffix).fsPath,
            text,
          );
          await cmd("openInline." + command);
        };
        const prior = requests.length;
        const other = "Other language convention";
        await writeFile(
          project.fsPath,
          JSON.stringify({
            go: { convention: example ? other : convention },
            markdown: {
              convention: example ? convention : other,
              example: example ?? "Example from Markdown",
            },
          }),
        );
        assert.equal(requests.length, prior);
        reply = answer;
        if (file === "guided.md") {
          const watcher = vs.workspace.createFileSystemWatcher("**/background.go");
          watcher.onDidCreate(() =>
            writeFile(vs.Uri.joinPath(folder, "background-seen").fsPath, "ok"),
          );
          try {
            await input("completeWithInstructions", instruction);
          } finally {
            watcher.dispose();
          }
        } else await input("completeWithInstructions", instruction);
        await until(() => requests.length > prior, "guided request for " + file);
        const prompt = requests.at(-1).prompt;
        assert.ok(prompt.includes(convention) && prompt.includes(instruction), prompt);
        assert.ok(!prompt.includes(other) && !prompt.includes("Example from Markdown"), prompt);
        if (example) assert.ok(prompt.includes(example), prompt);
        await sleep(320);
        await cmd("editor.action.inlineSuggest.commit");
        await until(() => doc.getText() === source + answer, "guided acceptance for " + file);
        await cmd("undo");
        await until(() => doc.getText() === source, "undo guided completion");
        await sleep(150);
        const after = requests.length;
        await cmd("openInline.trigger");
        await until(() => requests.length > after, "fresh ordinary request");
        const ordinary = requests.at(-1).prompt;
        for (const text of [instruction, convention, example].filter(Boolean))
          assert.ok(!ordinary.includes(text), ordinary);
        await cmd("editor.action.inlineSuggest.hide");
        await sleep(150);
        const count = requests.length;
        await input("completeWithInstructions", "Only this instruction", "-skip");
        await until(() => requests.length > count, "skip guidance for " + file);
        const skipped = requests.at(-1).prompt;
        assert.ok(skipped.includes("Only this instruction"), skipped);
        for (const text of [convention, example].filter(Boolean))
          assert.ok(!skipped.includes(text), skipped);
        await cmd("editor.action.inlineSuggest.hide");
        await change("exclude", ["**/.openinline.json"]);
        const excluded = requests.length;
        await input("completeWithInstructions", "Use only my hint", "-excluded");
        await until(() => requests.length > excluded, "excluded guidance for " + file);
        const isolated = requests.at(-1).prompt;
        assert.ok(
          isolated.includes("Use only my hint") && !isolated.includes(convention),
          isolated,
        );
        await change("exclude", []);
        await cmd("editor.action.inlineSuggest.hide");
        return prompt;
      };
      await guided(
        "guided.go",
        "package demo\nfunc add(a, b int) int {\n\treturn a +",
        "Use the arguments",
        "Add the second value",
        " b",
      );
      const afterGuard =
        "package demo\nfunc tiles(n int) int {\n\tif n == 1 {\n\t\treturn 2\n\t}\n\n\t";
      const nextGuard = "Return 5 for tile 4";
      const guardPrompt = await guided(
        "guided-guard.go",
        afterGuard,
        "Use early returns",
        nextGuard,
        "if n == 4 {\n\t\treturn 5\n\t}",
      );
      assert.ok(
        guardPrompt.includes(afterGuard + "// " + nextGuard + "\n<|fim_suffix|>"),
        guardPrompt,
      );
      await change("markdown", true);
      await guided(
        "guided.md",
        "# Release\n\nIssue: ",
        "Use the OPS key",
        "Reference ticket 284",
        "OPS-284",
        "Issue: OPS-179",
      );
    }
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
  const declaration = "package demo\n\ntype Row struct { Name string }\n";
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
    const source = "package demo\n\nfunc Label(v Row) string {\n\treturn v\n}\n";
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
