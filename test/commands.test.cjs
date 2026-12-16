const { test } = require("node:test");
const assert = require("node:assert/strict");
const { host } = require("./host.cjs");
const { load } = require("./load-module.cjs");
const manifest = require("../package.json");

test("one-time choices use only other listed models and never write settings or history", async (t) => {
  const history = new Map();
  const h = host(history);
  h.global.model = "normal";
  let selected;
  h.register({
    completeOnce: async (choose) => {
      selected = await choose("normal");
    },
  });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [{ id: "normal" }, { id: "other" }] }),
  );
  h.vs.window.showQuickPick = async (ids) => {
    assert.deepEqual(ids, ["other"]);
    return ids[0];
  };
  await h.invoke("completeWithAnotherModel");
  assert.equal(selected, "other");
  const controller = new AbortController();
  h.runtime.configurationSignal = controller.signal;
  h.vs.window.showQuickPick = async () => {
    controller.abort();
    return "other";
  };
  await h.invoke("completeWithAnotherModel");
  assert.equal(selected, undefined);
  assert.deepEqual(h.global, { model: "normal" });
  assert.equal(history.size, 0);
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
  assert.match(h.messages.pop(), /configured model is listed.*No model selected for go/);
  h.global.markdown = false;
  await h.invoke("check");
  assert.match(h.messages.pop(), /Select Model/);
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

test("language picker edits one option, allows zero and restores the Markdown limit", async () => {
  const h = host();
  h.register();
  h.global.languageSettings = { go: { temperature: 0.5 }, markdown: { maxTokens: 52 } };
  h.global.markdownMaxTokens = 30;
  h.vs.window.activeTextEditor.document.languageId = "markdown";
  let key = "maxTokens",
    input = "";
  h.vs.window.showQuickPick = async (items) => {
    assert.ok(!items.some((item) => item.key === "multiline"));
    return items.find((item) => item.key === key);
  };
  h.vs.window.showInputBox = async ({ validateInput, prompt }) => {
    assert.ok(validateInput("-1"));
    if (key === "maxTokens") {
      assert.match(prompt, /inherit 30/);
      assert.ok(validateInput("1.1"));
    }
    return input;
  };
  await h.invoke("tuneLanguage");
  assert.deepEqual(h.global.languageSettings, { go: { temperature: 0.5 } });
  key = "temperature";
  input = "0";
  await h.invoke("tuneLanguage");
  assert.equal(h.global.languageSettings.markdown.temperature, 0);
  input = "10001";
  await h.invoke("tuneLanguage");
  assert.equal(h.global.languageSettings.markdown.temperature, 0);
  h.vs.window.showInputBox = async () => {
    h.vs.window.activeTextEditor = undefined;
    return "1";
  };
  await h.invoke("tuneLanguage");
  assert.equal(h.global.languageSettings.markdown.temperature, 0);
});

test("language picker handles presets without modifying sibling selections", async () => {
  const h = host();
  h.register();
  h.global.languageSettings = { go: { maxTokens: 80 } };
  let preset = "compact";
  h.vs.window.showQuickPick = async (items) =>
    items.find((row) => row.key === "context" || row.label === preset);
  await h.invoke("tuneLanguage");
  assert.deepEqual(h.global.languageSettings.go, { maxTokens: 80, context: "compact" });
  preset = "Use inherited value";
  await h.invoke("tuneLanguage");
  assert.deepEqual(h.global.languageSettings.go, { maxTokens: 80 });
});

test("per-language source and lookup budgets can be cleared individually", async () => {
  const h = host();
  h.register();
  h.vs.window.activeTextEditor.document.languageId = "java";
  let key = "relatedContextBytes",
    input = "0";
  h.vs.window.showQuickPick = async (items) => items.find((item) => item.key === key);
  h.vs.window.showInputBox = async ({ validateInput }) => {
    assert.ok(validateInput("-1"));
    assert.ok(validateInput("0.5"));
    return input;
  };
  await h.invoke("tuneLanguage");
  assert.deepEqual(h.global.languageSettings.java, { relatedContextBytes: 0 });
  key = "prefixCharacters";
  input = "6000";
  await h.invoke("tuneLanguage");
  key = "relatedContextBytes";
  input = "";
  await h.invoke("tuneLanguage");
  assert.deepEqual(h.global.languageSettings.java, { prefixCharacters: 6000 });
  h.vs.window.activeTextEditor.document.languageId = "markdown";
  h.vs.window.showQuickPick = async (items) => {
    assert.ok(items.some((item) => item.key === "suffixCharacters"));
    assert.ok(items.every((item) => !["lookupMs", "relatedContextBytes"].includes(item.key)));
  };
  await h.invoke("tuneLanguage");
});
