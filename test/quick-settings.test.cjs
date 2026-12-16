const { test } = require("node:test");
const assert = require("node:assert/strict");
const { host } = require("./host.cjs");

function menuHost(storage) {
  const h = host(storage);
  let pick;
  h.vs.window.createQuickPick = () =>
    (pick = {
      selectedItems: [],
      onDidHide(fn) {
        this.hide = fn;
      },
      onDidAccept(fn) {
        this.accept = fn;
      },
      show() {},
      dispose() {
        this.closed = true;
      },
      choose(key) {
        const item = this.items.find((r) => r.toggle === key || r.action === key);
        assert.ok(item, key);
        this.activeItems = [item];
        return this.accept();
      },
    });
  h.register();
  return Object.assign(h, {
    open() {
      const done = h.invoke("quickSettings");
      return Object.assign(pick, { done });
    },
  });
}

test("quick settings keeps independent switches open without fetching models", async (t) => {
  const h = menuHost();
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected fetch");
  });
  const menu = h.open();
  for (const key of ["markdown", "code", "autoTrigger", "enabled"]) await menu.choose(key);
  assert.deepEqual(h.global, { markdown: true, code: false, autoTrigger: false, enabled: false });
  assert.match(menu.title, /disabled/);
  await menu.choose("enabled");
  assert.equal(h.global.enabled, true);
  assert.equal(h.global.code, false);
  assert.equal(menu.items.find((x) => x.toggle === "markdown").description, "On");
  assert.equal(menu.closed, undefined);
  menu.hide();
  await menu.done;
  assert.equal(menu.closed, true);
  assert.equal(fetch.mock.callCount(), 0);
});

function modelPicker(t, ids, storage) {
  const h = menuHost(storage);
  h.global.model = "base";
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: ids.map((id) => ({ id })) }),
  );
  async function choose(action, id) {
    let items;
    h.vs.window.showQuickPick = async (choices) => {
      items = choices;
      if (id !== undefined) return choices.find((row) => row.id === id);
    };
    const menu = h.open();
    await menu.choose(action);
    await menu.done;
    assert.ok(menu.closed);
    return items;
  }
  return { h, choose, fetch };
}

test("model pickers preserve the other model, support fallback and reject a stale server", async (t) => {
  const { h, choose } = modelPicker(t, ["coder", "writer"]);
  await choose("model", "coder");
  await choose("markdownModel", "writer");
  assert.deepEqual(h.global, { model: "coder", languageModels: { markdown: "writer" } });
  await choose("markdownModel", undefined);
  assert.equal(h.global.languageModels.markdown, "writer");
  await choose("markdownModel", "");
  assert.deepEqual(h.global, { model: "coder", languageModels: {} });
  const menu = h.open();
  h.vs.window.showQuickPick = async (items) => {
    h.global.endpoint = "http://localhost:8081/v1";
    return items.at(-1);
  };
  await menu.choose("model");
  await menu.done;
  assert.equal(h.global.model, "coder");
});

test("a Python selection survives dismissal and never changes the default or enables code on its own", async (t) => {
  const { h, choose } = modelPicker(t, ["base", "specialist"]);
  h.vs.window.activeTextEditor.document.languageId = "python";
  const warning = t.mock.method(h.vs.window, "showWarningMessage", async () => "Dismiss");
  const menu = h.open();
  const row = menu.items.find((item) => item.action === "languageModel");
  assert.match(row.label, /Model for python/);
  assert.match(row.detail, /openInline.additionalLanguages/);
  menu.hide();
  await menu.done;

  await choose("languageModel", "specialist");
  assert.deepEqual(h.global, { model: "base", languageModels: { python: "specialist" } });
  const [message, ...actions] = warning.mock.calls[0].arguments;
  assert.match(message, /python.*Additional Languages/);
  assert.deepEqual(actions, ["Enable Additional Languages", "Open Settings", "Dismiss"]);
  await h.invoke("switchToPreviousModel");
  assert.deepEqual(h.global, { model: "base", languageModels: {} });
  await choose("languageModel", undefined);
  await choose("languageModel", "");
  await choose("model", "specialist");
  assert.equal(warning.mock.callCount(), 1);
});

test("enabling a language from the notification changes only the offered switch", async (t) => {
  for (const [language, key, action] of [
    ["python", "additionalLanguages", "Enable Additional Languages"],
    ["rust", "additionalLanguages", "Enable Additional Languages"],
    ["go", "code", "Enable Code"],
    ["markdown", "markdown", "Enable Markdown"],
  ]) {
    const { h, choose } = modelPicker(t, ["base", "chosen"]);
    h.global[key] = false;
    h.global.enabled = false;
    h.vs.window.activeTextEditor.document.languageId = language;
    const prompt = t.mock.method(h.vs.window, "showWarningMessage", async (_, first) => first);
    const picker = language === "markdown" ? "markdownModel" : "languageModel";
    await choose(picker, "chosen");
    assert.equal(prompt.mock.calls[0].arguments[1], action);
    assert.deepEqual(h.global, {
      enabled: false,
      model: "base",
      [key]: true,
      languageModels: { [language]: "chosen" },
    });
    await choose(picker, "base");
    assert.equal(prompt.mock.callCount(), 1);
  }
});

test("multiple blockers and unlisted generic languages open settings without granting access", async (t) => {
  const { h, choose } = modelPicker(t, ["base", "other"]);
  h.global.code = false;
  h.vs.window.activeTextEditor.document.languageId = "python";
  const prompt = t.mock.method(h.vs.window, "showWarningMessage", async () => "Open Settings");
  await choose("languageModel", "other");
  assert.match(
    prompt.mock.calls[0].arguments[0],
    /openInline.code.*openInline.additionalLanguages/,
  );
  assert.deepEqual(prompt.mock.calls[0].arguments.slice(1), ["Open Settings", "Dismiss"]);
  assert.deepEqual(h.calls.at(-1), ["openInline.settings"]);
  assert.equal(h.global.code, false);
  assert.equal(h.global.additionalLanguages, undefined);

  h.global.code = true;
  h.global.additionalLanguages = true;
  h.global.languageModels.ruby = "base";
  h.vs.window.activeTextEditor.document.languageId = "ruby";
  await choose("languageModel", "other");
  assert.match(prompt.mock.calls[1].arguments[0], /Add ruby to openInline.genericLanguages/);
  assert.deepEqual(prompt.mock.calls[1].arguments.slice(1), ["Open Settings", "Dismiss"]);
  assert.equal(h.global.genericLanguages, undefined);
});

test("an old notification cannot enable suggestions for a changed server, route or language policy", async (t) => {
  for (const change of [
    { endpoint: "http://localhost:8081/v1" },
    { languageModels: { python: "replacement" } },
    { code: false },
  ]) {
    const { h, choose } = modelPicker(t, ["other"]);
    h.vs.window.activeTextEditor.document.languageId = "python";
    h.vs.window.showWarningMessage = async () => {
      Object.assign(h.global, change);
      return "Enable Additional Languages";
    };
    await choose("languageModel", "other");
    assert.equal(h.global.additionalLanguages, undefined);
  }
});

test("model discovery drops blank and malformed IDs before selection, comparison and history", async (t) => {
  const { h, choose } = modelPicker(t, [
    "",
    "  ",
    null,
    13,
    " \t ",
    " padded ",
    "bad\nmodel",
    "bad\u2028id",
    "real model",
    "real model",
  ]);
  const rows = await choose("languageModel", "  ");
  assert.deepEqual(
    rows.map((row) => row.id),
    ["", "real model"],
  );
  assert.equal(h.global.languageModels, undefined);
  await choose("languageModel", "real model");
  assert.equal(h.settings.settings().languageModels.go, "real model");
  assert.deepEqual(
    (await choose("model")).filter((item) => item.id).map((item) => item.id),
    ["real model"],
  );
});

test("quick settings can reset overrides offline without reading credentials or listing models", async (t) => {
  const { h, choose, fetch } = modelPicker(t, []);
  const read = t.mock.method(h.ctx.secrets, "get");
  h.global.languageModels = { python: "other", markdown: "writer" };
  h.global.markdownModel = "old-writer";
  const options = await choose("resetModel", undefined);
  assert.ok(options.some((row) => row.id === "python"));
  assert.equal(h.global.languageModels.python, "other");
  await choose("resetModel", "python");
  assert.deepEqual(h.global.languageModels, { markdown: "writer" });
  await choose("resetModel", "markdown");
  assert.deepEqual(h.global.languageModels, {});
  assert.equal(h.global.markdownModel, "old-writer");
  await choose("resetModel", "markdown");
  assert.equal(h.global.markdownModel, undefined);
  assert.equal(h.global.model, "base");
  assert.equal(read.mock.callCount(), 0);
  assert.equal(fetch.mock.callCount(), 0);
  const menu = h.open();
  assert.ok(!menu.items.some((row) => row.action === "resetModel"));
  menu.hide();
  await menu.done;
});

test("a stale local reset cannot erase newer selections", async () => {
  const h = menuHost();
  h.global.languageModels = { go: "a" };
  const controller = new AbortController();
  h.runtime.configurationSignal = controller.signal;
  h.vs.window.showQuickPick = async (rows) => {
    h.global.languageModels = { go: "b", python: "c" };
    controller.abort();
    return rows[0];
  };
  const menu = h.open();
  await menu.choose("resetModel");
  await menu.done;
  assert.deepEqual(h.global.languageModels, { go: "b", python: "c" });
});

test("a failed model list still offers an explicit reset for the selected language", async (t) => {
  const { h, choose, fetch } = modelPicker(t, []);
  h.global.languageModels = { go: "retired", python: "other" };
  fetch.mock.mockImplementation(async () => new Response("", { status: 404 }));
  const options = await choose("languageModel", undefined);
  assert.deepEqual(
    options.map((row) => row.label),
    ["Use default model"],
  );
  assert.equal(h.global.languageModels.go, "retired");
  await choose("languageModel", "");
  assert.deepEqual(h.global.languageModels, { python: "other" });
  await h.invoke("selectModel");
  assert.match(h.messages.pop(), /HTTP 404/);
});

test("quick timeout uses the manifest bounds and leaves cancelled changes alone", async () => {
  const h = menuHost();
  assert.equal(h.settings.settings().timeoutMs, 3000);
  for (const value of ["5000", undefined]) {
    const expected = value === undefined ? 5000 : 3000;
    let valid;
    h.vs.window.showInputBox = async (opts) => {
      assert.equal(opts.value, String(expected));
      valid = opts.validateInput;
      return value;
    };
    const menu = h.open();
    assert.equal(
      menu.items.find((item) => item.action === "timeoutMs").description,
      expected + " ms",
    );
    await menu.choose("timeoutMs");
    await menu.done;
    for (const invalid of ["", "99", "10001", "2.5", "1e3"]) assert.ok(valid(invalid));
    for (const ms of ["100", "5000", "10000"]) assert.equal(valid(ms), undefined);
    assert.equal(h.global.timeoutMs, 5000);
  }
});

test("one-time model selection is shown only for enabled languages with a model", async () => {
  const h = menuHost();
  h.global.model = "example";
  const menu = h.open();
  await menu.choose("completeWithAnotherModel");
  await menu.done;
  assert.deepEqual(h.calls.at(-1), ["openInline.completeWithAnotherModel"]);
  h.vs.window.activeTextEditor.document.languageId = "markdown";
  const disabled = h.open();
  assert.ok(!disabled.items.some((r) => r.action === "completeWithAnotherModel"));
  disabled.hide();
  await disabled.done;
});

test("quick settings offers instructions only for built-in languages", async () => {
  const h = menuHost();
  let menu = h.open();
  assert.equal(menu.items.filter((r) => r.action === "completeWithInstructions").length, 1);
  await menu.choose("completeWithInstructions");
  await menu.done;
  assert.deepEqual(h.calls.at(-1), ["openInline.completeWithInstructions"]);
  h.vs.window.activeTextEditor.document.languageId = "markdown";
  menu = h.open();
  await menu.choose("completeWithInstructions");
  await menu.done;
  assert.deepEqual(h.calls.at(-1), ["openInline.completeWithInstructions"]);
  h.vs.window.activeTextEditor.document.languageId = "python";
  menu = h.open();
  await menu.choose("completeWithInstructions");
  await menu.done;
  assert.deepEqual(h.calls.at(-1), ["openInline.completeWithInstructions"]);
  h.vs.window.activeTextEditor.document.languageId = "ruby";
  menu = h.open();
  assert(!menu.items.some((r) => r.action === "completeWithInstructions"));
  menu.hide();
  await menu.done;
});

test("removing the Markdown mapping restores the previous model without changing other languages", async (t) => {
  const { h, choose } = modelPicker(t, ["q:go", "q:md"]);
  Object.assign(h.global, {
    model: "q",
    markdownModel: "writer",
    languageModels: { markdown: "q:md", rust: "other" },
  });
  await choose("languageModel", "q:go");
  assert.deepEqual(h.global.languageModels, { markdown: "q:md", rust: "other", go: "q:go" });
  await choose("languageModel", "");
  const restore = (await choose("markdownModel", ""))[0];
  assert.equal(restore.label, "Use saved Markdown model");
  assert.equal(restore.description, "writer");
  assert.deepEqual(h.global.languageModels, { rust: "other" });
  assert.equal(h.global.markdownModel, "writer");
  assert.equal(h.global.model, "q");

  const reset = (await choose("markdownModel", ""))[0];
  assert.equal(reset.label, "Use default model");
  assert.equal(reset.description, "q");
  assert.ok(!Object.hasOwn(h.global, "markdownModel"));
  assert.deepEqual(h.global.languageModels, { rust: "other" });
});

test("default and Markdown precede the editor-specific model without a duplicate Markdown row", async () => {
  const h = menuHost();
  h.global.additionalLanguages = true;
  for (const id of ["go", "typescriptreact", "markdown"]) {
    h.vs.window.activeTextEditor.document.languageId = id;
    const menu = h.open();
    const models = menu.items.filter((row) =>
      ["model", "markdownModel", "languageModel"].includes(row.action),
    );
    assert.deepEqual(
      models.map((row) => row.action),
      id === "markdown" ? ["model", "markdownModel"] : ["model", "markdownModel", "languageModel"],
    );
    if (id !== "markdown") assert.ok(models.at(-1).label.endsWith("Model for " + id));
    menu.hide();
    await menu.done;
  }
});

test("recent models persist in the profile, filter the live list and stay scoped to server and API mode", async (t) => {
  const ids = ["base", "one", "two", "three", "four", "five", "six", "six"];
  const storage = new Map();
  const { h, choose } = modelPicker(t, ids, storage);
  for (const id of ids.slice(1)) await choose("model", id);
  const prior = JSON.stringify([...storage]);
  assert.ok(!prior.includes("127.0.0.1"));
  const resumed = modelPicker(t, ids, storage);
  resumed.h.global.model = h.global.model;
  ids.splice(ids.indexOf("five"), 1);
  const rows = await resumed.choose("markdownModel");
  assert.deepEqual(
    rows.map((row) => row.label),
    [
      "Use default model",
      "Recently used",
      "six",
      "four",
      "three",
      "two",
      "one",
      "Other models",
      "base",
    ],
  );
  assert.equal(rows.find((row) => row.id === "six").description, "Current");
  assert.equal(JSON.stringify([...storage]), prior, "cancelling should preserve history");

  for (const overrides of [{ apiMode: "responses" }, { endpoint: "http://localhost:9200/v1" }]) {
    Object.assign(resumed.h.global, { apiMode: "fim" }, overrides);
    const choices = await resumed.choose("model");
    assert.ok(!choices.some((row) => row.label === "Recently used"));
    await resumed.h.invoke("switchToPreviousModel");
    assert.match(resumed.h.messages.pop(), /No previous model/);
    assert.equal(resumed.h.global.model, "six");
  }
});

test("previous model toggles an override and restores inheritance without touching other languages", async (t) => {
  const { h, choose } = modelPicker(t, ["base", "fast", "writer"]);
  const status = t.mock.method(h.vs.window, "setStatusBarMessage");
  h.global.markdown = true;
  await choose("languageModel", "fast");
  await choose("markdownModel", "writer");
  const menu = h.open();
  assert.equal(
    menu.items.find((row) => row.action === "switchToPreviousModel").description,
    "go → base",
  );
  await menu.choose("switchToPreviousModel");
  await menu.done;
  assert.deepEqual(h.global.languageModels, { markdown: "writer" });
  h.global.showModelInStatusBar = true;
  await h.invoke("switchToPreviousModel");
  assert.deepEqual(
    status.mock.calls.map((call) => call.arguments),
    [
      ["OpenInline · go → base", 3000],
      ["OpenInline · go → fast", 3000],
    ],
  );
  assert.deepEqual(h.global.languageModels, { go: "fast", markdown: "writer" });
  h.vs.window.activeTextEditor.document.languageId = "markdown";
  await h.invoke("switchToPreviousModel");
  assert.deepEqual(h.global.languageModels, { go: "fast" });
  await h.invoke("switchToPreviousModel");
  assert.deepEqual(h.global.languageModels, { go: "fast", markdown: "writer" });
  assert.equal(h.global.model, "base");
});

test("default switching works without an editor and preserves overrides and the saved Markdown model", async (t) => {
  const { h, choose } = modelPicker(t, ["base", "second", "writer", "alternate"]);
  h.global.markdownModel = "writer";
  await choose("markdownModel", "alternate");
  await choose("model", "second");
  await h.invoke("switchToPreviousModel");
  assert.equal(h.global.model, "base");
  const editor = h.vs.window.activeTextEditor;
  h.vs.window.activeTextEditor = undefined;
  await h.invoke("switchToPreviousModel");
  assert.equal(h.global.model, "second");
  assert.equal(h.global.languageModels.markdown, "alternate");
  editor.document.languageId = "markdown";
  h.vs.window.activeTextEditor = editor;
  await h.invoke("switchToPreviousModel");
  assert.deepEqual(h.global.languageModels, {});
  assert.equal(h.global.markdownModel, "writer");
  await h.invoke("switchToPreviousModel");
  assert.equal(h.global.languageModels.markdown, "alternate");
});

test("a missing previous ID or a changed editor never applies a stale switch", async (t) => {
  const ids = ["base", "alternate"];
  const { h, choose, fetch } = modelPicker(t, ids);
  await h.invoke("switchToPreviousModel");
  assert.equal(fetch.mock.callCount(), 0);
  await choose("languageModel", "alternate");
  ids.shift();
  await h.invoke("switchToPreviousModel");
  assert.match(h.messages.pop(), /no longer listed/);
  assert.equal(h.global.languageModels.go, "alternate");
  fetch.mock.mockImplementationOnce(async () => {
    h.vs.window.activeTextEditor.document.languageId = "markdown";
    return Response.json({ data: [{ id: "base" }] });
  });
  await h.invoke("switchToPreviousModel");
  assert.equal(h.global.languageModels.go, "alternate");
});

test("Quick Settings closes before launching Guided Setup without changing preferences", async () => {
  const h = menuHost();
  const menu = h.open();
  await menu.choose("guidedSetup");
  await menu.done;
  assert.equal(menu.closed, true);
  assert.deepEqual(h.calls, [["openInline.guidedSetup"]]);
  assert.deepEqual(h.global, {});
});
