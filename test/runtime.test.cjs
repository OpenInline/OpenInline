const { test } = require("node:test");
const assert = require("node:assert/strict");
const { host } = require("./host.cjs");
const { load } = require("./load-module.cjs");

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

test("a failed warm-up credential read is distinct from a network error", async (t) => {
  const h = host();
  Object.assign(h.global, { model: "local", warmUpModel: true });
  h.ctx.secrets.get = async () => {
    throw Error("private keychain message");
  };
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected");
  });
  const { Runtime } = load("runtime", { vscode: h.vs, "./settings": h.settings });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(rt.state, "Credential unavailable");
  assert.equal(fetch.mock.callCount(), 0);
});

test("deactivation retires pending dashboard actions and warm-up callbacks", async (t) => {
  const h = host();
  Object.assign(h.global, { model: "coder", warmUpModel: true, metrics: true });
  const key = Promise.withResolvers();
  h.ctx.secrets.get = () => key.promise;
  const sort = Promise.withResolvers();
  h.vs.window.showQuickPick = () => sort.promise;
  const destination = Promise.withResolvers();
  h.vs.window.showSaveDialog = () => destination.promise;
  h.vs.workspace.fs = { writeFile: () => assert.fail("export after disposal") };

  const { Runtime } = load("runtime", { vscode: h.vs, "./settings": h.settings });
  const rt = new Runtime(h.ctx.secrets, () => {});
  const sorting = rt.manageStats("sort");
  const exporting = rt.manageStats("export");
  rt.dispose();

  const dashboard = t.mock.method(rt, "dashboard", () => {});
  const render = t.mock.method(rt, "render", () => {});
  key.resolve(undefined);
  sort.resolve("Model name");
  destination.resolve({ scheme: "file" });
  await Promise.all([sorting, exporting]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(dashboard.mock.callCount(), 0);
  assert.equal(render.mock.callCount(), 0);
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
  assert.equal(rt.state, "No model assigned");
  h.global.markdown = false;
  rt.reload();
  assert.equal(rt.state, "Select model");
});

function statusHost(t, overrides = {}) {
  const h = host();
  Object.assign(h.global, { model: "base", warmUpModel: false }, overrides);
  const items = new Map();
  h.vs.window.createStatusBarItem = (id) => {
    const item = {
      show() {
        this.visible = true;
      },
      hide() {
        this.visible = false;
      },
      dispose() {
        this.disposed = true;
      },
    };
    assert.ok(!items.has(id), "duplicate status item " + id);
    items.set(id, item);
    return item;
  };
  const calls = [];
  const { Runtime } = load("runtime", {
    vscode: h.vs,
    "./settings": h.settings,
    "./transport": { warmUp: async (_, model) => calls.push(model) },
  });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  function focus(languageId) {
    h.vs.window.activeTextEditor = languageId ? { document: { languageId } } : undefined;
    rt.focus();
  }
  return { rt, calls, focus, bar: items.get("openInline"), items, global: h.global };
}

test("disabled editors keep quick settings available without warming either model", async (t) => {
  const { rt, bar, focus, global, calls } = statusHost(t, {
    model: "coder",
    code: false,
    markdown: false,
    warmUpModel: true,
  });
  assert.equal(bar.command, "openInline.quickSettings");
  assert.equal(rt.state, "Code off");
  assert.ok(bar.visible);
  focus("markdown");
  assert.equal(rt.state, "Markdown off");
  assert.ok(bar.visible);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, []);
  global.markdown = true;
  rt.reload();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["coder"]);
});

test("inactive mappings stay reachable without warm-up or an active model indicator", async (t) => {
  const { rt, items, bar, focus, global, calls } = statusHost(t, {
    model: "",
    warmUpModel: true,
    showModelInStatusBar: true,
    languageModels: { python: "snake", rust: "crab", ruby: "gem" },
  });
  focus("java");
  assert.ok(!bar.visible);
  focus("python");
  assert.ok(bar.visible);
  assert.equal(rt.state, "Additional languages off");
  assert.doesNotMatch(bar.tooltip, /snake/);
  focus("rust");
  assert.equal(rt.state, "Additional languages off");
  global.additionalLanguages = true;
  focus("ruby");
  rt.reload();
  assert.equal(rt.state, "Language not enabled");
  assert.ok(bar.visible);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, []);
  assert.ok(!items.has("openInline.activeModel"));

  focus("python");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["snake"]);
  assert.match(items.get("openInline.activeModel").text, /snake/);

  focus("rust");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["snake", "crab"]);
  assert.match(items.get("openInline.activeModel").text, /crab/);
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

test("the performance panel renders session totals, refreshes and clears disabled metrics", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const h = host();
  h.global.metrics = true;
  h.vs.ViewColumn = { Beside: 2 };
  const webview = {};
  let visibilityChanged;
  const panel = {
    visible: true,
    webview,
    onDidChangeViewState(listener) {
      visibilityChanged = listener;
    },
    onDidDispose() {},
    dispose() {},
  };
  h.vs.window.createWebviewPanel = () => panel;
  const { Runtime } = load("runtime", { vscode: h.vs, "./settings": h.settings });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());

  rt.stats.cache = 2;
  rt.dashboard();
  assert.match(webview.html, /Cache hits<\/dt><dd>2</);
  rt.stats.cache++;
  t.mock.timers.tick(1000);
  assert.match(webview.html, /Cache hits<\/dt><dd>3</);
  panel.visible = false;
  visibilityChanged();
  const refresh = t.mock.method(rt, "updatePanel");
  rt.stats.cache++;
  t.mock.timers.tick(3000);
  assert.equal(refresh.mock.callCount(), 0);
  assert.match(webview.html, /Cache hits<\/dt><dd>3</);
  panel.visible = true;
  visibilityChanged();
  assert.match(webview.html, /Cache hits<\/dt><dd>4</);
  panel.visible = false;
  visibilityChanged();
  h.global.metrics = false;
  rt.reload();
  assert.equal(webview.html, "");
  panel.visible = true;
  visibilityChanged();
  assert.doesNotMatch(webview.html, /Cache hits/);
  assert.match(webview.html, /openInline.metrics/);
});

test("fast and cancelled requests leave the status label alone while reporting live state", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { rt, bar } = statusHost(t);
  const idle = bar.text;
  assert.equal(idle, "$(code) OpenInline: Enabled");

  for (const result of [true, undefined, true]) {
    const finish = rt.start("base");
    assert.equal(rt.state, "Generating");
    assert.match(bar.tooltip, /Generating/);
    t.mock.timers.tick(249);
    assert.equal(bar.text, idle);
    finish(result);
    assert.match(bar.tooltip, /Enabled/);
    t.mock.timers.tick(20);
    assert.equal(bar.text, idle);
  }
  t.mock.timers.tick(500);
  assert.equal(bar.text, idle);
});

test("overlapping and closely spaced requests share a spinner without resizing the label", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { rt, bar } = statusHost(t, { autoTrigger: false });
  const first = rt.start("base");
  t.mock.timers.tick(200);
  const second = rt.start("base");
  first();
  t.mock.timers.tick(50);
  const busy = "$(sync~spin) OpenInline: Manual";
  assert.equal(bar.text, busy);
  second(true);
  assert.equal(rt.state, "Manual");
  assert.match(bar.tooltip, /Manual/);
  t.mock.timers.tick(249);
  assert.equal(bar.text, busy);

  const third = rt.start("base");
  t.mock.timers.tick(50);
  assert.equal(bar.text, busy);
  third();
  t.mock.timers.tick(249);
  assert.equal(bar.text, busy);
  t.mock.timers.tick(1);
  assert.equal(bar.text, "$(code) OpenInline: Manual");
});

test("errors and configuration changes take precedence over pending spinner transitions", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { rt, bar, global } = statusHost(t);
  const fail = rt.start("base");
  t.mock.timers.tick(250);
  fail("HTTP 503");
  assert.equal(bar.text, "$(warning) OpenInline: HTTP 503");
  const retry = rt.start("base");
  assert.equal(bar.text, "$(warning) OpenInline: HTTP 503");
  retry(true);
  assert.equal(bar.text, "$(code) OpenInline: Enabled");

  const stale = rt.start("base");
  global.enabled = false;
  rt.reload();
  stale(true);
  t.mock.timers.tick(500);
  assert.equal(bar.text, "$(code) OpenInline: Disabled");
});

test("disposing the runtime cancels a pending spinner update", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { rt, bar } = statusHost(t);
  rt.start("base");
  const render = t.mock.method(bar, "show");
  rt.dispose();
  t.mock.timers.tick(500);
  assert.equal(render.mock.callCount(), 0);
});

test("the tooltip follows the active route without a second item by default", (t) => {
  const { rt, focus, bar, items } = statusHost(t, {
    additionalLanguages: true,
    allowRemoteEndpoint: true,
    languageModels: { go: "go-small", typescriptreact: "tsx-special" },
  });
  assert.equal(items.size, 1);
  assert.match(bar.tooltip, /go-small/);
  assert.match(bar.tooltip, /Remote HTTPS/);
  const finish = rt.start("go-small");
  assert.match(bar.tooltip, /Generating.*go-small/s);
  focus("typescriptreact");
  finish("HTTP 404");
  assert.match(bar.tooltip, /tsx-special/);
  assert.doesNotMatch(bar.tooltip, /go-small|404/);
  focus("typescript");
  assert.match(bar.tooltip, /base/);
  assert.doesNotMatch(bar.tooltip, /tsx-special/);
  assert.equal(items.size, 1);
});

test("the optional model item follows overrides, resets and disabled languages", (t) => {
  const { rt, focus, bar, items, global } = statusHost(t, {
    markdown: true,
    markdownModel: "legacy-writer",
    languageModels: { markdown: "new-writer" },
  });
  global.showModelInStatusBar = true;
  rt.reload();
  const indicator = items.get("openInline.activeModel");
  assert.equal(indicator.command, "openInline.quickSettings");
  assert.ok(indicator.visible);
  assert.match(indicator.text, /base/);
  focus("markdown");
  assert.match(indicator.text, /new-writer/);
  global.languageModels = {};
  rt.reload();
  assert.match(indicator.text, /legacy-writer/);
  global.markdown = false;
  rt.reload();
  assert.ok(!indicator.visible);
  assert.ok(bar.visible);
  assert.doesNotMatch(bar.tooltip, /writer/);
  focus("plaintext");
  assert.ok(!indicator.visible && !bar.visible);
  focus("go");
  assert.ok(indicator.visible);
  focus(undefined);
  assert.ok(!indicator.visible && !bar.visible);

  focus("go");
  global.showModelInStatusBar = false;
  rt.reload();
  assert.ok(!indicator.visible);
  assert.match(bar.tooltip, /base/);
  global.showModelInStatusBar = true;
  rt.reload();
  assert.ok(indicator.visible);
  t.after(() => assert.ok(indicator.disposed));
});

test("model display keeps full IDs in tooltips and clears stale choices on settings errors", (t) => {
  const name = "team/$(warning)-code-" + "a".repeat(48) + "-7B-Q8";
  const { rt, items, global, bar } = statusHost(t, { model: name, showModelInStatusBar: true });
  const indicator = items.get("openInline.activeModel");
  assert.ok(bar.tooltip.includes(name) && indicator.tooltip.includes(name));
  assert.match(indicator.text, /team.*….*-7B-Q8$/);
  assert.ok(!indicator.text.includes("$(warning)"));
  global.enabled = false;
  rt.reload();
  assert.ok(!indicator.visible && !bar.tooltip.includes(name));
  global.enabled = true;
  global.model = "";
  rt.reload();
  assert.ok(!indicator.visible);
  assert.match(bar.tooltip, /Select model/);
  global.model = "other";
  rt.reload();
  assert.ok(indicator.visible);
  global.showModelInStatusBar = "yes";
  rt.reload();
  assert.ok(!indicator.visible);
  assert.equal(bar.command, "openInline.diagnostics");
  assert.doesNotMatch(bar.tooltip, /other/);
});

test("dashboard management honors cancellation and never exports a reset session", async (t) => {
  const h = host();
  h.global.metrics = true;
  h.vs.ViewColumn = { Beside: 2 };
  const webview = {};
  h.vs.window.createWebviewPanel = (_id, _title, _column, options) => {
    assert.equal(options.enableScripts, false);
    assert.deepEqual(options.enableCommandUris, [
      "openInline.dashboardAction",
      "openInline.sortStats",
      "openInline.resetStats",
      "openInline.exportStats",
    ]);
    return {
      webview,
      visible: true,
      onDidChangeViewState() {},
      onDidDispose() {},
      dispose() {},
      reveal() {},
    };
  };
  const { Runtime } = load("runtime", { vscode: h.vs, "./settings": h.settings });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  rt.stats.recordCall("private", "test").offer(12);
  rt.dashboard();
  assert.match(webview.html, /aria-current="page">Overview/);
  rt.dashboardAction("Models & Languages");
  assert.match(webview.html, /Sort · Most recently used/);
  h.vs.window.showQuickPick = async () => "Most offers";
  await rt.manageStats("sort");
  assert.match(webview.html, /Most offers/);
  const written = [];
  h.vs.workspace.fs = { writeFile: async (_, data) => written.push(data.toString()) };
  h.vs.window.showSaveDialog = async () => undefined;
  await rt.manageStats("export");
  assert.equal(written.length, 0);
  h.vs.window.showSaveDialog = async () => ({ scheme: "file" });
  await rt.manageStats("export");
  assert.doesNotMatch(written[0], /private/);
  assert.equal(JSON.parse(written[0]).groups[0].offers, 1);
  h.vs.window.showWarningMessage = async () => undefined;
  await rt.manageStats("reset");
  assert.equal(rt.stats.routes.length, 1);
  h.vs.window.showWarningMessage = async () => "Reset";
  h.vs.window.showSaveDialog = async () => {
    await rt.manageStats("reset");
    return { scheme: "file" };
  };
  await rt.manageStats("export");
  assert.equal(written.length, 1);
  assert.equal(rt.stats.routes.length, 0);
  assert.equal(rt.config.metrics, true);
  assert.doesNotMatch(webview.html, /private/);
});

test("activity controls survive tab switches and invalid endpoints, then clear on reset or opt-out", async (t) => {
  const { CompletionDetails } = require("../out/details");
  const h = host();
  h.global.metrics = true;
  h.vs.ViewColumn = { Beside: 2 };
  let close;
  const webview = {};
  h.vs.window.createWebviewPanel = () => ({
    visible: true,
    webview,
    onDidDispose(fn) {
      close = fn;
    },
    onDidChangeViewState() {},
    dispose() {},
    reveal() {},
  });
  const { Runtime } = load("runtime", { vscode: h.vs, "./settings": h.settings });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  const add = (name, outcome = "Offered") => {
    const details = new CompletionDetails();
    rt.stats.activity.start(name, "go", details);
    details.outcome = outcome;
    details.finish();
  };
  for (let n = 0; n < 12; n++) add("model-" + n);
  assert.equal(rt.stats.activity.rows().length, 10);
  rt.stats.recordCall("model-11", "go");
  rt.dashboard();
  rt.dashboardAction("Recent Activity");
  assert.match(webview.html, /model-11/);
  rt.dashboardAction("pause");
  add("cancelled-model", "Cancelled");
  rt.dashboardAction("Diagnostics");
  assert.doesNotMatch(webview.html, /model-11/);
  rt.dashboardAction("clear");
  rt.dashboardAction("Recent Activity");
  assert.match(webview.html, /model-11/);
  rt.dashboardAction("toggleCancelled");
  assert.doesNotMatch(webview.html, /cancelled-model/);

  h.global.endpoint = "invalid";
  h.global.metricsHistorySize = 1;
  rt.reload();
  assert.doesNotMatch(webview.html, /model-11/);
  delete h.global.endpoint;
  rt.reload();
  assert.match(webview.html, /model-11/);
  assert.doesNotMatch(webview.html, /model-10/);
  rt.dashboardAction("resume");
  assert.match(webview.html, /cancelled-model/);
  assert.doesNotMatch(webview.html, /model-11/);
  close();
  rt.dashboard();
  assert.match(webview.html, /aria-current="page">Recent Activity/);
  rt.dashboardAction("clear");
  assert.match(webview.html, /No recent attempts/);
  assert.equal(rt.stats.calls, 1);
  add("before-reset");
  rt.dashboardAction("pause");
  h.vs.window.showWarningMessage = async () => "Reset";
  await rt.manageStats("reset");
  assert.equal(rt.stats.calls, 0);
  assert.match(webview.html, /No recent attempts/);
  add("after-reset");
  rt.dashboardAction("pause");
  assert.match(webview.html, /after-reset/);
  h.global.metrics = false;
  rt.reload();
  h.global.metrics = true;
  rt.reload();
  assert.match(webview.html, /No recent attempts/);
  assert.doesNotMatch(webview.html, /after-reset|Resume updates/);
});
