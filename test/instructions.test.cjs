const { test } = require("node:test");
const assert = require("node:assert/strict");
const { host } = require("./host.cjs");
const { load } = require("./load-module.cjs");

function guidanceHost() {
  const h = host();
  const position = {
    isEqual(other) {
      return other === this;
    },
  };
  const doc = { version: 1, languageId: "go", uri: { scheme: "file", fsPath: "sum.go" } };
  const editor = {
    document: doc,
    selection: { active: position, isEmpty: true },
    selections: [{}],
  };
  h.vs.window.activeTextEditor = editor;
  let folder = "first";
  h.vs.workspace.getWorkspaceFolder = () => ({
    name: folder,
    uri: { fsPath: folder, toString: () => folder },
  });
  let allowed = true;
  h.vs.ThemeIcon = class {
    constructor(id) {
      this.id = id;
    }
  };
  const projects = new Map();
  const reads = [];
  h.vs.Uri = { joinPath: (uri, name) => ({ fsPath: uri.fsPath + "/" + name }) };
  const { Instructions } = load("instructions", {
    "./project": {
      projectFile: ".openinline.json",
      readProject: async (root, lang) => {
        reads.push([root, lang]);
        const value = projects.get(root);
        if (value instanceof Error) throw value;
        return value?.[lang] ?? {};
      },
    },
    vscode: h.vs,
    "./settings": h.settings,
    "./scope": { permitted: async () => allowed },
    "./context": { excluded: () => false },
  });
  const actions = new Instructions();
  const cfg = { ...h.settings.settings(), model: "good", markdown: true };
  const boxes = [];
  h.vs.window.createInputBox = () => {
    const box = {
      value: "",
      onDidTriggerButton(fn) {
        this.trigger = fn;
      },
      onDidChangeValue(fn) {
        this.changed = fn;
      },
      onDidAccept(fn) {
        this.accept = fn;
      },
      onDidHide(fn) {
        this.hide = fn;
      },
      dispose() {},
      show() {
        boxes.push(this);
        const next = h.inputs.shift();
        if (next === undefined) return this.hide();
        if (h.skip) {
          assert.equal(this.buttons[0].tooltip, "Skip project guidance once");
          this.trigger();
          h.skip = false;
        }
        if (h.stale) actions.cancel();
        this.value = next;
        this.changed(next);
        this.accept();
        this.hide();
      },
    };
    return box;
  };
  const open = async (text) => {
    h.inputs.push(text);
    await actions.open(cfg, false, () => actions.cancel());
    h.inputs.length = 0;
  };
  return {
    ...h,
    editor,
    doc,
    position,
    actions,
    projects,
    reads,
    cfg,
    boxes,
    open,
    skip: () => {
      h.skip = true;
    },
    stale: () => {
      h.stale = true;
    },
    folder: (value) => (folder = value),
    allow: (value) => (allowed = value),
    take: () => actions.take(doc, position, cfg)?.guidance,
  };
}

test("a one-off model skips project guidance and expires on changes during selection", async () => {
  const h = guidanceHost();
  const ask = (pick) => h.actions.open(h.cfg, false, () => h.actions.cancel(), pick);
  const take = () => h.actions.take(h.doc, h.position, h.cfg);
  await ask(async (model) => {
    assert.equal(model, "good");
    return "other";
  });
  assert.deepEqual(take(), { model: "other" });
  assert.equal(take(), undefined);
  await ask(async () => {
    h.doc.version++;
    return "other";
  });
  assert.equal(take(), undefined);
  await ask(async () => undefined);
  assert.equal(take(), undefined);
  h.allow(false);
  await ask(() => assert.fail("discovery on excluded file"));
  assert.deepEqual(h.reads, []);
  assert.deepEqual(h.calls, [["editor.action.inlineSuggest.trigger"]]);
});

test("one-time instructions bind to the original editor, cursor, version and configuration", async () => {
  const h = guidanceHost();
  const ask = () => h.open("Only once");
  await ask();
  assert.equal(h.take().instruction, "Only once");
  assert.equal(h.take(), undefined);
  await ask();
  h.doc.version++;
  assert.equal(h.take(), undefined);
  await ask();
  assert.equal(h.actions.take(h.doc, h.position, { ...h.cfg }), undefined);
  await ask();
  h.editor.selection.active = { isEqual: () => false };
  h.actions.moved(h.editor);
  h.editor.selection.active = h.position;
  assert.equal(h.take(), undefined);
  await ask();
  h.vs.window.activeTextEditor = { ...h.editor };
  assert.equal(h.take(), undefined);
  assert.equal(h.calls.length, 5);
  assert(h.calls.every((a) => a.length === 1 && a[0] === "editor.action.inlineSuggest.trigger"));
});

test("an unrelated provider callback does not consume a pending instruction", async () => {
  const h = guidanceHost();
  await h.open("Keep this intent");
  assert.equal(h.actions.take({ ...h.doc }, h.position, h.cfg), undefined);
  assert.equal(h.actions.take(h.doc, { isEqual: () => false }, h.cfg), undefined);
  assert.equal(h.take()?.instruction, "Keep this intent");
  assert.equal(h.take(), undefined);
});

test("a late failure of an earlier trigger leaves the newer instruction intact", async () => {
  const h = guidanceHost();
  let reject, started;
  const waiting = new Promise((r) => {
    started = r;
  });
  let first = true;
  h.vs.commands.executeCommand = () => {
    if (!first) return Promise.resolve();
    first = false;
    started();
    return new Promise((_, fail) => {
      reject = fail;
    });
  };
  const old = h.open("Earlier");
  await waiting;
  await h.open("Later");
  reject(Error("old trigger failed"));
  await assert.rejects(old, /old trigger failed/);
  assert.equal(h.take()?.instruction, "Later");
});

test("only the active language and folder contribute saved project guidance", async () => {
  const h = guidanceHost();
  h.projects.set("first", {
    go: { convention: "Use UTC" },
    markdown: { convention: "Use issue numbers", example: "Issue: OPS-31" },
  });
  await h.open("");
  assert.deepEqual(h.take(), { instruction: "", convention: "Use UTC" });
  h.doc.languageId = "markdown";
  await h.open("");
  assert.deepEqual(h.take(), {
    instruction: "",
    convention: "Use issue numbers",
    example: "Issue: OPS-31",
  });
  assert.match(h.boxes.at(-1).prompt, /\.openinline\.json/);
  h.skip();
  await h.open("Ignore the issue style");
  assert.deepEqual(h.take(), { instruction: "Ignore the issue style" });
  await h.open("");
  assert.equal(h.take().example, "Issue: OPS-31");
  h.folder("other");
  await h.open("local");
  assert.deepEqual(h.take(), { instruction: "local" });
  h.folder("first");
  h.projects.set("first", { markdown: { example: "Issue: NEW-9" } });
  await h.open("");
  assert.deepEqual(h.take(), { instruction: "", example: "Issue: NEW-9" });
  h.projects.delete("first");
  await h.open("");
  assert.equal(h.take(), undefined);
  h.projects.set("first", Error("private text"));
  await h.open("Still works");
  assert.match(h.boxes.at(-1).prompt, /Ignoring invalid/);
  assert.doesNotMatch(h.boxes.at(-1).prompt, /private text/);
  assert.deepEqual(h.take(), { instruction: "Still works" });
});

test("ineligible files, disabled settings, cancellation and stale input never trigger a request", async () => {
  const h = guidanceHost();
  const ask = () => h.open("Describe this");
  h.allow(false);
  await ask();
  h.allow(true);
  h.vs.workspace.isTrusted = false;
  await ask();
  h.vs.workspace.isTrusted = true;
  h.cfg.enabled = false;
  await ask();
  h.cfg.enabled = true;
  h.cfg.code = false;
  await ask();
  h.cfg.code = true;
  h.editor.selection.isEmpty = false;
  await ask();
  h.editor.selection.isEmpty = true;
  assert.equal(h.boxes.length, 0);
  assert.equal(h.reads.length, 0);
  await h.open(undefined);
  await h.open("<|fim_suffix|>");
  h.stale();
  await ask();
  assert.equal(h.calls.length, 0);
  assert.equal(h.take(), undefined);
});

test("guided completion scopes each additional language to its own project convention", async () => {
  const h = guidanceHost();
  h.cfg.additionalLanguages = true;
  h.projects.set("first", { java: { convention: "Use List" }, go: { convention: "Use slices" } });
  h.doc.languageId = "java";
  await h.open("Sort values");
  assert.deepEqual(h.take(), { convention: "Use List", instruction: "Sort values" });
  assert.equal(h.take(), undefined);
  h.doc.languageId = "ruby";
  h.cfg.genericLanguages = ["ruby"];
  await h.open("Sort again");
  assert.equal(h.take(), undefined);
  assert.deepEqual(h.reads, [["first", "java"]]);
});
