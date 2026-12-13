const { test } = require("node:test");
const assert = require("node:assert/strict");
const { host } = require("./host.cjs");

function menuHost() {
  const h = host();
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

test("model pickers preserve the other model, support fallback and reject a stale server", async (t) => {
  const h = menuHost();
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [{ id: "coder" }, { id: "writer" }] }),
  );
  async function choose(key, id) {
    const menu = h.open();
    h.vs.window.showQuickPick = async (items) => items.find((x) => x.id === id);
    await menu.choose(key);
    await menu.done;
    assert.ok(menu.closed);
  }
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

test("quick settings offers only the one-time command for Go and Markdown", async () => {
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
  assert(!menu.items.some((r) => r.action === "completeWithInstructions"));
  menu.hide();
  await menu.done;
});

test("removing the Markdown mapping restores the previous model without changing other languages", async (t) => {
  const h = menuHost();
  Object.assign(h.global, {
    model: "q",
    markdownModel: "writer",
    languageModels: { markdown: "q:md", rust: "other" },
  });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [{ id: "q:go" }, { id: "q:md" }] }),
  );
  async function choose(action, id) {
    const menu = h.open();
    let selected;
    h.vs.window.showQuickPick = async (choices) => {
      selected = choices.find((x) => x.id === id);
      return selected;
    };
    await menu.choose(action);
    await menu.done;
    return selected;
  }
  await choose("languageModel", "q:go");
  assert.deepEqual(h.global.languageModels, { markdown: "q:md", rust: "other", go: "q:go" });
  await choose("languageModel", "");
  const restore = await choose("markdownModel", "");
  assert.equal(restore.label, "Use previous Markdown model");
  assert.equal(restore.description, "writer");
  assert.deepEqual(h.global.languageModels, { rust: "other" });
  assert.equal(h.global.markdownModel, "writer");
  assert.equal(h.global.model, "q");

  const reset = await choose("markdownModel", "");
  assert.equal(reset.label, "Use default model");
  assert.equal(reset.description, "q");
  assert.ok(!Object.hasOwn(h.global, "markdownModel"));
  assert.deepEqual(h.global.languageModels, { rust: "other" });
});
