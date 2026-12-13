const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./load-module.cjs");
const manifest = require("../package.json");

function host() {
  const commands = {};
  const global = {};
  const workspace = {};
  const keys = new Map();
  const messages = [];
  const calls = [];
  const inputs = [];
  const subscriptions = [];
  const vs = {
    ConfigurationTarget: { Global: 1 },
    StatusBarAlignment: { Right: 2 },
    QuickPickItemKind: { Separator: -1 },
    commands: {
      registerCommand: (id, f) => (commands[id] = f),
      executeCommand: (...args) => calls.push(args),
    },
    workspace: {
      isTrusted: true,
      getConfiguration: (section) => ({
        inspect: (key) => ({
          globalValue: global[key],
          workspaceValue: workspace[key],
          defaultValue: manifest.contributes.configuration.properties[section + "." + key].default,
        }),
        update: async (key, value, target) => {
          assert.equal(target, 1);
          global[key] = value;
        },
      }),
    },
    window: {
      activeTextEditor: { document: { languageId: "go" } },
      createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }),
      showInformationMessage: (m) => messages.push(m),
      showWarningMessage: (m) => messages.push(m),
      showErrorMessage: (m) => messages.push(m),
      showInputBox: async (config) => {
        assert.ok(config.password);
        return inputs.shift();
      },
      showQuickPick: async (ids) => ids.at(-1),
    },
  };
  const ctx = {
    extension: { id: "test.openinline" },
    subscriptions,
    secrets: {
      get: async (k) => keys.get(k),
      store: async (k, v) => keys.set(k, v),
      delete: async (k) => keys.delete(k),
    },
  };
  const settings = load("settings", { vscode: vs });
  const discovery = load("discovery", { "./settings": settings });
  const { registerCommands } = load("commands", {
    vscode: vs,
    "./settings": settings,
    "./discovery": discovery,
    "./quickSettings": load("quickSettings", { vscode: vs }),
  });
  const invoke = (id) => commands["openInline." + id]();
  const runtime = {
    configurationSignal: new AbortController().signal,
    connection: (state) => calls.push(state),
  };
  return {
    settings,
    discovery,
    register(overrides = {}) {
      registerCommands(ctx, {
        runtime,
        stats: () => calls.push("dashboard"),
        cancelPending() {},
        guide() {},
        diagnostics: async () => "OK",
        ...overrides,
      });
    },
    vs,
    ctx,
    global,
    workspace,
    keys,
    commands,
    inputs,
    messages,
    calls,
    invoke,
    runtime,
  };
}

test("every contributed option is machine-scoped and uses the schema default", () => {
  const h = host(),
    cfg = h.settings.settings(),
    props = manifest.contributes.configuration.properties;
  assert.equal(Object.keys(props).length, 35);
  for (const [name, s] of Object.entries(props)) {
    assert.equal(s.scope, "machine");
    assert.ok(s.description.length > 15);
    const id = name.split(".")[1];
    assert.deepEqual(
      cfg[{ endpoint: "base", allowRemoteEndpoint: "allowRemote" }[id] || id],
      s.default,
    );
    if (s.minimum !== undefined) {
      for (const invalid of [s.maximum + 1, s.minimum - 1, NaN, "15"]) {
        h.global[id] = invalid;
        assert.throws(() => h.settings.settings());
      }
      delete h.global[id];
    }
  }
  Object.assign(h.workspace, {
    apiMode: "responses",
    endpoint: "https://example.invalid/v1",
    code: false,
    markdown: true,
    markdownModel: "workspace-model",
    markdownMaxTokens: 900,
    additionalLanguages: true,
    genericLanguages: ["rust"],
    allowRemoteEndpoint: true,
    metrics: true,
    model: "x",
  });
  assert.deepEqual(h.settings.settings(), cfg);
  for (const bad of [
    { exclude: [null] },
    { markdown: "true" },
    { markdownModel: false },
    { markdownMaxTokens: 1.5 },
    { additionalLanguages: "true" },
    { genericLanguages: ["*"] },
    { genericLanguages: [2] },
    { autoTrigger: "false" },
    { maxTokens: 1.2 },
    { lookupMs: 2.5 },
    { timeoutMs: 150.2 },
    { template: "custom" },
    { multiline: "always" },
    { context: "x" },
    { allowRemoteEndpoint: "true" },
  ]) {
    Object.assign(h.global, bad);
    assert.throws(() => h.settings.settings());
    delete h.global[Object.keys(bad)[0]];
  }
});

test("all commands register, keys are scoped, cancel preserves and empty removes, picker and settings use this installation", async (t) => {
  const h = host(),
    sent = [];
  t.mock.method(globalThis, "fetch", async (url, o) => {
    sent.push(o.headers.get("Authorization"));
    return new Response('{"data":[{"id":"a"},{"id":"b"}]}');
  });
  h.register();
  assert.deepEqual(
    Object.keys(h.commands).sort(),
    manifest.contributes.commands.map((c) => c.command).sort(),
  );
  h.inputs.push("test-key", undefined, "");
  await h.invoke("setKey");
  await h.invoke("setKey");
  assert.equal(h.keys.size, 1);
  await h.invoke("selectModel");
  assert.equal(h.global.model, "b");
  await h.invoke("check");
  assert.match(h.messages.pop(), /configured model is listed/);
  h.global.endpoint = "http://localhost:8080/v1";
  await h.invoke("check");
  delete h.global.endpoint;
  await h.invoke("setKey");
  assert.equal(h.keys.size, 0);
  await h.invoke("check");
  assert.deepEqual(sent, ["Bearer test-key", "Bearer test-key", null, null]);
  await h.invoke("toggle");
  assert.equal(h.global.enabled, false);
  await h.invoke("trigger");
  assert.match(h.messages.pop(), /Toggle/);
  await h.invoke("toggle");
  await h.invoke("trigger");
  await h.invoke("settings");
  await h.invoke("stats");
  assert.deepEqual(h.calls.slice(-3), [
    ["editor.action.inlineSuggest.trigger"],
    ["workbench.action.openSettings", "@ext:test.openinline"],
    "dashboard",
  ]);
});

test("model discovery rechecks permission, endpoint and credential lifetime after SecretStorage", async (t) => {
  const sent = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [{ id: "stale" }] }),
  );
  for (const command of ["selectModel", "check"]) {
    for (const change of ["disable", "endpoint", "secret"]) {
      const h = host();
      Object.assign(h.global, {
        endpoint: "https://example.invalid/v1",
        allowRemoteEndpoint: true,
      });
      const controller = new AbortController();
      h.runtime.configurationSignal = controller.signal;
      h.register();
      h.ctx.secrets.get = async () => {
        if (change === "disable") h.global.allowRemoteEndpoint = false;
        if (change === "endpoint") h.global.endpoint = "http://localhost:8000";
        if (change === "secret") controller.abort();
        return "dummy";
      };
      await h.invoke(command);
      assert.equal(sent.mock.callCount(), 0);
      assert.equal(h.global.model, undefined);
      assert.deepEqual(h.calls, []);
    }
  }
});

test("reloading credentials aborts outstanding discovery and ignores stale results", async (t) => {
  const h = host();
  h.global.warmUpModel = false;
  const { Runtime } = load("runtime", { vscode: h.vs, "./settings": h.settings });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  h.register({ runtime: rt });
  let request;
  t.mock.method(globalThis, "fetch", async (_, { signal }) => {
    request = signal;
    rt.reload(true);
    return Response.json({ data: [{ id: "obsolete" }] });
  });
  await h.invoke("selectModel");
  assert.equal(request.aborted, true);
  assert.equal(h.global.model, undefined);
  assert.deepEqual(h.messages, []);
});

test("an invalidated model list cannot open a picker or announce a connection", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: [{ id: "old" }] }));

  for (const command of ["selectModel", "check"]) {
    const h = host();
    const controller = new AbortController();
    h.runtime.configurationSignal = controller.signal;
    h.runtime.connection = () => queueMicrotask(() => controller.abort());
    const picker = t.mock.method(h.vs.window, "showQuickPick");
    h.register();

    await h.invoke(command);

    assert.equal(controller.signal.aborted, true);
    assert.equal(picker.mock.callCount(), 0);
    assert.deepEqual(h.messages, []);
  }
});

test("model errors survive unrelated model activity and successful discovery", async (t) => {
  const h = host();
  Object.assign(h.global, {
    model: "coder",
    markdown: true,
    markdownModel: "writer",
    warmUpModel: false,
  });
  const { Runtime } = load("runtime", { vscode: h.vs, "./settings": h.settings });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  const focus = (lang) => {
    h.vs.window.activeTextEditor.document.languageId = lang;
    rt.focus();
  };
  rt.start("coder")("HTTP 404");
  assert.equal(rt.state, "HTTP 404");
  rt.connection(true);
  assert.equal(rt.state, "HTTP 404");
  focus("markdown");
  assert.equal(rt.state, "Enabled");
  rt.start("writer")(true);
  focus("go");
  assert.equal(rt.state, "HTTP 404");
  rt.start("coder")();
  assert.equal(rt.state, "HTTP 404");
  rt.start("coder")(true);
  assert.equal(rt.state, "Enabled");
});

test("late warm-up results cannot overwrite a newer generation outcome", async (t) => {
  const h = host();
  Object.assign(h.global, { model: "coder", warmUpModel: true });
  let finish;
  const { Runtime } = load("runtime", {
    vscode: h.vs,
    "./settings": h.settings,
    "./transport": {
      warmUp: () =>
        new Promise((resolve, reject) => {
          finish = { resolve, reject };
        }),
      failureStatus: () => "Timed out",
    },
  });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  await tick();
  rt.start("coder")("HTTP 404");
  finish.resolve();
  await tick();
  assert.equal(rt.state, "HTTP 404");
  rt.reload(true);
  await tick();
  rt.start("coder")(true);
  finish.reject(Error());
  await tick();
  assert.equal(rt.state, "Enabled");
});

test("battery transitions block warm-up and invalidate active work, disabled checks do not poll", async (t) => {
  const h = host();
  let pending,
    checks = 0,
    warm = 0,
    resets = 0;
  Object.assign(h.global, { model: "test", warmUpModel: true, pauseOnBattery: true });
  const { Runtime } = load("runtime", {
    vscode: h.vs,
    "./settings": h.settings,
    "./power": {
      readPower: () => {
        checks++;
        return new Promise((resolve) => (pending = resolve));
      },
    },
    "./transport": {
      warmUp: async () => {
        warm++;
      },
    },
  });
  const rt = new Runtime(h.ctx.secrets, () => resets++);
  t.after(() => rt.dispose());
  const tick = () => new Promise((r) => setImmediate(r));
  assert.ok(rt.paused);
  pending("battery");
  await tick();
  assert.equal(rt.state, "Paused on battery");
  assert.equal(warm, 0);
  rt.reload();
  pending("ac");
  await tick();
  assert.equal(rt.state, "Enabled");
  assert.equal(warm, 1);
  rt.focus();
  assert.equal(warm, 1);
  const end = rt.start("test");
  assert.equal(rt.state, "Generating");
  rt.reload();
  pending("unknown");
  await tick();
  end(false);
  assert.ok(rt.paused);
  assert.ok(resets >= 5);
  h.global.pauseOnBattery = false;
  rt.reload();
  await tick();
  assert.equal(checks, 3);
  assert.equal(warm, 2);
  h.vs.workspace.isTrusted = false;
  rt.reload(true);
  await tick();
  assert.equal(warm, 2);
});

test("Markdown selects its own model, falls back on blank and never changes code", () => {
  const h = host();
  const { settings } = h.settings;
  const { modelFor } = require("../out/languages");
  Object.assign(h.global, { model: "coder", markdown: true });
  for (const value of ["", "   ", " writer "]) {
    h.global.markdownModel = value;
    const cfg = settings();
    assert.equal(modelFor(cfg, "markdown"), value.trim() || "coder");
    for (const rules of ["go", "python", "generic"]) assert.equal(modelFor(cfg, rules), "coder");
  }
  h.global.model = "";
  assert.equal(modelFor(settings(), "markdown"), "writer");
  assert.equal(modelFor(settings(), "go"), "");
});

test("Check Connection validates an active Markdown override only", async (t) => {
  const h = host();
  t.mock.method(globalThis, "fetch", async () => new Response('{"data":[{"id":"a"},{"id":"b"}]}'));
  h.register();
  Object.assign(h.global, { model: "a", markdownModel: "missing" });
  await h.invoke("check");
  assert.match(h.messages.pop(), /configured model is listed/);
  h.global.markdown = true;
  await h.invoke("check");
  assert.match(h.messages.pop(), /markdownModel/);
  h.global.markdownModel = " b ";
  await h.invoke("check");
  assert.match(h.messages.pop(), /Both configured models/);
  h.global.model = " ";
  await h.invoke("check");
  assert.match(h.messages.pop(), /Select Model/);
});

test("warm-up follows the active editor and skips already warmed models", async (t) => {
  const h = host(),
    calls = [];
  Object.assign(h.global, {
    model: "coder",
    markdown: true,
    markdownModel: "writer",
    warmUpModel: true,
  });
  const { Runtime } = load("runtime", {
    vscode: h.vs,
    "./settings": h.settings,
    "./transport": {
      warmUp: async (_, model) => {
        calls.push(model);
      },
    },
  });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  await tick();
  const doc = h.vs.window.activeTextEditor.document;
  for (const language of ["markdown", "go", "markdown"]) {
    doc.languageId = language;
    rt.focus();
    await tick();
  }
  assert.deepEqual(calls, ["coder", "writer"]);
  h.global.model = "";
  rt.reload();
  assert.equal(rt.state, "Enabled");
  doc.languageId = "go";
  rt.focus();
  assert.equal(rt.state, "Select model");
});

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
  assert.deepEqual(h.global, { model: "coder", markdownModel: "writer" });
  await choose("markdownModel", undefined);
  assert.equal(h.global.markdownModel, "writer");
  await choose("markdownModel", "");
  assert.deepEqual(h.global, { model: "coder", markdownModel: "" });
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

test("disabled editors keep quick settings available without warming either model", async (t) => {
  const h = host(),
    calls = [];
  Object.assign(h.global, { model: "coder", code: false, markdown: false, warmUpModel: true });
  const bar = {
    show() {
      this.visible = true;
    },
    hide() {
      this.visible = false;
    },
    dispose() {},
  };
  h.vs.window.createStatusBarItem = () => bar;
  const { Runtime } = load("runtime", {
    vscode: h.vs,
    "./settings": h.settings,
    "./transport": { warmUp: async (_, model) => calls.push(model) },
  });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  assert.equal(bar.command, "openInline.quickSettings");
  assert.equal(rt.state, "Code off");
  assert.ok(bar.visible);
  h.vs.window.activeTextEditor.document.languageId = "markdown";
  rt.focus();
  assert.equal(rt.state, "Markdown off");
  assert.ok(bar.visible);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, []);
  h.global.markdown = true;
  rt.reload();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["coder"]);
});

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
    take: () => actions.take(doc, position, cfg),
  };
}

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

test("upgrade with missing contributions uses packaged defaults and validates explicit user overrides", () => {
  const h = host();
  const missing = new Set([
    "apiMode",
    "code",
    "markdown",
    "markdownMaxTokens",
    "markdownModel",
    "languageModels",
    "inputPricePerMillion",
    "cachedInputPricePerMillion",
    "cacheWrite30mPricePerMillion",
    "cacheWrite12hPricePerMillion",
    "outputPricePerMillion",
  ]);
  const config = h.vs.workspace.getConfiguration("openInline");
  h.vs.workspace.getConfiguration = () => ({
    inspect(key) {
      if (!missing.has(key)) return config.inspect(key);
      return key in h.global || key in h.workspace
        ? { globalValue: h.global[key], workspaceValue: h.workspace[key] }
        : undefined;
    },
  });
  Object.assign(h.global, { model: "legacy", timeoutMs: 1500, context: "extended" });
  Object.assign(h.workspace, { apiMode: "responses", markdown: true, outputPricePerMillion: 10 });
  const cfg = h.settings.settings();
  assert.equal(cfg.model, "legacy");
  assert.equal(cfg.timeoutMs, 1500);
  assert.equal(cfg.context, "extended");
  for (const key of missing)
    assert.deepEqual(
      cfg[key],
      manifest.contributes.configuration.properties["openInline." + key].default,
    );
  h.global.markdown = true;
  assert.equal(h.settings.settings().markdown, true);
  h.global.markdownMaxTokens = 0;
  assert.throws(() => h.settings.settings(), /openInline.markdownMaxTokens.*1 to 1024/);
  h.global.markdownMaxTokens = null;
  assert.throws(() => h.settings.settings(), /openInline.markdownMaxTokens/);
});

test("diagnostics catch an oversized unsaved buffer even when the file on disk passes", async (t) => {
  const h = host();
  h.ctx.extension.packageJSON = { version: "test" };
  const cfg = h.settings.settings();
  h.vs.workspace.getWorkspaceFolder = () => ({ uri: { fsPath: "/mock" } });
  h.vs.workspace.getConfiguration = () => ({ get: () => true });
  const { diagnosticReport } = load("diagnostics", {
    "./discovery": h.discovery,
    vscode: h.vs,
    "./settings": h.settings,
    "./context": { excluded: () => false },
    "./scope": { permitted: async () => true },
  });
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: [] }));
  let buffer = "日".repeat(180000);
  Object.assign(h.vs.window.activeTextEditor.document, {
    uri: { scheme: "file" },
    lineCount: 1,
    lineAt: () => ({ range: { end: buffer.length } }),
    offsetAt: (n) => n,
    getText: () => buffer,
  });
  const report = () => diagnosticReport(h.ctx, { ...h.runtime, config: cfg, state: "Enabled" });
  assert.match(await report(), /buffer.*512 KiB/);
  buffer = "a".repeat(512 * 1024);
  assert.match(await report(), /passes the language/);
});

test("diagnostics distinguish secret storage, discovery errors and missing model without leaking inputs", async (t) => {
  const h = host();
  h.vs.window.activeTextEditor = undefined;
  h.ctx.extension.packageJSON = { version: "test" };
  h.global.model = "private-model";
  h.global.markdown = true;
  h.global.markdownModel = "private-writer";
  const rt = { ...h.runtime, config: h.settings.settings(), state: "Timed out" };
  const { diagnosticReport } = load("diagnostics", {
    "./discovery": h.discovery,
    vscode: h.vs,
    "./settings": h.settings,
    "./context": {},
  });
  const sent = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [{ id: "private-model" }] }),
  );
  h.ctx.secrets.get = async () => {
    throw Error("private-message");
  };
  let report = await diagnosticReport(h.ctx, rt);
  assert.match(report, /SecretStorage/);
  assert.doesNotMatch(report, /private-/);
  assert.equal(sent.mock.callCount(), 0);
  h.ctx.secrets.get = async () => "private-key";
  report = await diagnosticReport(h.ctx, rt);
  assert.match(report, /Timed out/);
  assert.match(report, /openInline.model is listed/);
  assert.match(report, /openInline.markdownModel is absent/);
  assert.doesNotMatch(report, /private-|127.0.0.1/);
  sent.mock.mockImplementation(async () => new Response("private-error", { status: 401 }));
  assert.match(await diagnosticReport(h.ctx, rt), /HTTP 401.*API Key/);
  sent.mock.mockImplementation(async () => new Response("private-error"));
  assert.match(await diagnosticReport(h.ctx, rt), /Invalid response/);
  h.ctx.secrets.get = async () => {
    rt.config = undefined;
    return "private-key";
  };
  assert.match(await diagnosticReport(h.ctx, rt), /Settings changed/);
  assert.equal(sent.mock.callCount(), 3);
});

test("language maps are user-only, trim model IDs and reject invalid entries", () => {
  const h = host();
  const { modelFor } = require("../out/languages");
  h.workspace.languageModels = { go: "untrusted" };
  h.global.model = "default";
  assert.equal(modelFor(h.settings.settings(), "go"), "default");
  h.global.languageModels = { go: "  local:go ", markdown: "local:write", "c++": "native" };
  const cfg = h.settings.settings();
  assert.equal(modelFor(cfg, "go"), "local:go");
  assert.equal(modelFor(cfg, "c++"), "native");
  assert.equal(modelFor(cfg, "toString"), "default");
  for (const invalid of [
    null,
    [],
    "x",
    { go: "  " },
    { go: 42 },
    { "*": "private" },
    { "x y": "private" },
    JSON.parse('{"__proto__":"private"}'),
  ]) {
    h.global.languageModels = invalid;
    assert.throws(
      h.settings.settings,
      (e) =>
        e instanceof h.settings.SettingError &&
        e.message.includes("languageModels") &&
        !e.message.includes("private"),
    );
  }
});

test("connection checks ignore shadowed and disabled routes", async (t) => {
  const h = host();
  h.register();
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [{ id: "q:go" }, { id: "q:md" }] }),
  );
  Object.assign(h.global, {
    model: "missing",
    markdown: true,
    markdownModel: "missing",
    languageModels: { go: "q:go", markdown: "q:md", python: "missing" },
  });
  await h.invoke("check");
  assert.match(h.messages.pop(), /Both configured/);
  h.global.additionalLanguages = true;
  await h.invoke("check");
  assert.match(h.messages.pop(), /languageModels.python/);
  h.global.languageModels.python = "q:go";
  await h.invoke("check");
  assert.match(h.messages.pop(), /Select Model/);
});

test("quick settings edits just the selected language and restores Markdown fallback", async (t) => {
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
    h.vs.window.showQuickPick = async (choices) => choices.find((x) => x.id === id);
    await menu.choose(action);
    await menu.done;
  }
  await choose("languageModel", "q:go");
  assert.deepEqual(h.global.languageModels, { markdown: "q:md", rust: "other", go: "q:go" });
  await choose("languageModel", "");
  await choose("markdownModel", "");
  assert.deepEqual(h.global.languageModels, { rust: "other" });
  assert.equal(h.global.markdownModel, "writer");
  assert.equal(h.global.model, "q");
});

test("warm-up and errors follow exact IDs across languages with shared rules", async (t) => {
  const h = host(),
    calls = [];
  Object.assign(h.global, {
    warmUpModel: true,
    additionalLanguages: true,
    model: "base",
    languageModels: { go: "q:go", typescriptreact: "q:tsx" },
  });
  const { Runtime } = load("runtime", {
    vscode: h.vs,
    "./settings": h.settings,
    "./transport": {
      warmUp: async (_, model) => {
        calls.push(model);
      },
    },
  });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  await tick();
  rt.start("q:tsx")("HTTP 404");
  const doc = h.vs.window.activeTextEditor.document;
  for (const lang of ["typescript", "typescriptreact", "go"]) {
    doc.languageId = lang;
    rt.focus();
    await tick();
    assert.equal(rt.state, lang === "typescriptreact" ? "HTTP 404" : "Enabled");
  }
  rt.reload();
  await tick();
  assert.deepEqual(calls, ["q:go", "base", "q:tsx"]);
  h.global.languageModels.go = "q:new";
  rt.reload();
  await tick();
  assert.equal(calls.at(-1), "q:new");
});
