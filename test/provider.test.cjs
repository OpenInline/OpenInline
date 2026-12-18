const { test } = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate: settle } = require("node:timers/promises");
const { load } = require("./load-module.cjs");
const { host } = require("./host.cjs");

// Exercise activation through HTTP dispatch. Every host, secret and response is local to a test.
function fixture(t, settings = {}) {
  const h = host();
  const { vs, ctx } = h;
  Object.assign(h.global, {
    model: "local",
    definitions: false,
    debounceMs: 0,
    completionCache: true,
    warmUpModel: false,
    ...settings,
  });
  const text = "return ";
  const cursor = { isEqual: (position) => position === cursor };
  const doc = {
    languageId: "go",
    fileName: "/mock/a.go",
    uri: { scheme: "file", fsPath: "/mock/a.go", toString: () => "file:///mock/a.go" },
    version: 1,
    lineCount: 1,
    lineAt: () => ({ range: { end: text.length } }),
    offsetAt: (position) => (position === cursor ? text.length : position),
    getText: () => text,
  };

  const edits = [];
  const events = {};
  const listen = (name) => (callback) => {
    events[name] = callback;
  };
  const ignore = () => {};
  ctx.secrets.onDidChange = listen("secret");
  Object.assign(vs.workspace, {
    getWorkspaceFolder: () => ({ uri: { fsPath: "/mock", toString: () => "file:///mock" } }),
    createFileSystemWatcher: () => ({
      onDidCreate: ignore,
      onDidChange: ignore,
      onDidDelete: ignore,
    }),
    onDidChangeTextDocument: listen("edit"),
    onDidChangeWorkspaceFolders: ignore,
    onDidChangeConfiguration: listen("config"),
    onDidOpenTextDocument: listen("open"),
    onDidCloseTextDocument: listen("closed"),
  });
  Object.assign(vs.window, {
    activeTextEditor: { document: doc, selection: { active: cursor } },
    onDidChangeTextEditorVisibleRanges: ignore,
    onDidChangeWindowState: ignore,
    onDidChangeActiveTextEditor: listen("focus"),
    onDidChangeTextEditorSelection: ignore,
  });
  let provider;
  vs.languages = {
    registerInlineCompletionItemProvider(_selectors, registered) {
      provider = registered;
    },
  };
  vs.InlineCompletionTriggerKind = { Invoke: 1 };
  vs.Range = class {
    constructor(start, end) {
      this.start = start;
      this.end = end;
    }
  };
  vs.InlineCompletionItem = class {
    constructor(insertText, range) {
      this.insertText = insertText;
      this.range = range;
    }
  };

  const access = { allowed: true, excluded: false };
  const shared = { vscode: vs, "./settings": h.settings };
  const { Provider } = load("provider", {
    ...shared,
    "./runtime": load("runtime", {
      ...shared,
      "./power": { readPower: async () => h.power ?? "battery" },
    }),
    "./members": load("members", { vscode: vs }),
    "./context": {
      ContextIndex: class {
        clear() {}
        gather() {
          return access.snippets ?? [];
        }
        changed(document, changes) {
          edits.push([document, changes]);
        }
      },
      excluded: () => access.excluded,
    },
    "./instructions": {
      askGoal: async () => h.inputs.shift(),
      Instructions: class {
        cancel() {}
        moved() {}
      },
    },
    "./scope": { permitted: async () => access.allowed },
  });
  const { activate } = load("extension", {
    vscode: vs,
    "./commands": { registerCommands: h.registerCommands },
    "./diagnostics": {},
    "./notifications": h.notifications,
    "./guidedSetup": h.setup,
    "./portions": load("portions", { vscode: vs }),
    "./provider": { Provider },
  });
  const requests = [];
  t.mock.method(globalThis, "fetch", async (_, init) => {
    requests.push({ ...JSON.parse(init.body), auth: init.headers.get("Authorization") });
    return Response.json({ choices: [{ text: "value", finish_reason: "stop" }] });
  });
  const api = activate(ctx);
  t.after(() => {
    for (const entry of ctx.subscriptions) entry?.dispose?.();
  });
  const controller = new AbortController();

  function suggest(selectedCompletionInfo, target = doc, signal = controller.signal) {
    const token = {
      get isCancellationRequested() {
        return signal.aborted;
      },
      onCancellationRequested(listener) {
        signal.addEventListener("abort", listener);
        return { dispose: () => signal.removeEventListener("abort", listener) };
      },
    };
    return provider.provideInlineCompletionItems(
      target,
      cursor,
      { triggerKind: 0, selectedCompletionInfo },
      token,
    );
  }
  return { h, api, doc, cursor, edits, events, access, controller, requests, suggest, provider };
}

test("accepted suggestions keep the original route and cached offers do not start a request", async (t) => {
  const { h, suggest, requests, api } = fixture(t, {
    metrics: true,
    languageModels: { go: "private-model" },
  });
  const [first] = await suggest();
  const [second] = await suggest();
  assert.equal(requests.length, 1);
  assert.equal(first.command.arguments[1], second.command.arguments[1]);
  assert.equal(typeof first.command.arguments[1], "number");
  h.vs.window.activeTextEditor = undefined;
  await h.commands[first.command.command](...first.command.arguments);
  const stats = api.metricsSnapshot();
  assert.equal(stats.cache, 1);
  assert.equal(stats.acceptedChars, first.insertText.length);
  assert.doesNotMatch(JSON.stringify(stats) + JSON.stringify(first.command), /private-model/);
});

test("a battery pause keeps the goal for this file, but changing credentials clears it", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { h, events, suggest, requests, api } = fixture(t, { pauseOnBattery: true });
  await settle();
  const goal = "Report totals in cents.";
  h.inputs.push(goal);
  await h.invoke("setSessionGoal");
  t.mock.timers.tick(30_000);
  await settle();
  assert.equal(api.status(), "Paused on battery");
  assert.deepEqual(await suggest(), []);
  assert.equal(requests.length, 0);

  h.power = "ac";
  t.mock.timers.tick(30_000);
  await settle();
  await suggest();
  assert.ok(requests.at(-1).prompt.includes(goal));

  events.secret();
  await settle();
  await suggest();
  assert.equal(requests.length, 2);
  assert.ok(!requests.at(-1).prompt.includes(goal));
});

test("the provider rechecks cancellation and document freshness after reading a key", async (t) => {
  for (const change of ["none", "cancel", "edit", "close"]) {
    const { h, doc, controller, requests, suggest } = fixture(t);
    const keyRequested = Promise.withResolvers();
    const key = Promise.withResolvers();
    h.ctx.secrets.get = () => {
      keyRequested.resolve();
      return key.promise;
    };
    const result = suggest();
    await keyRequested.promise;
    if (change === "cancel") controller.abort();
    if (change === "edit") doc.version++;
    if (change === "close") doc.isClosed = true;
    key.resolve(undefined);

    const items = await result;
    await settle();
    assert.equal(requests.length, change === "none" ? 1 : 0, change);
    assert.deepEqual(
      items.map((item) => item.insertText),
      change === "none" ? ["value"] : [],
      change,
    );
  }
});

test("cancelled workers detach from a pending key read while the next request shares it", async (t) => {
  const { h, suggest, provider, requests, controller } = fixture(t);
  const key = Promise.withResolvers();
  const read = t.mock.method(h.ctx.secrets, "get", () => key.promise);
  const generate = t.mock.method(provider, "generate");

  const first = suggest();
  await settle();
  controller.abort();
  assert.deepEqual(await first, []);

  const second = suggest(undefined, undefined, new AbortController().signal);
  await settle();
  assert.equal(read.mock.callCount(), 1);
  assert.equal(generate.mock.callCount(), 2);
  assert.equal(requests.length, 0);

  const worker = generate.mock.calls[0].result;
  const outcome = await Promise.race([worker.catch((error) => error.name), settle()]);
  assert.equal(outcome, "AbortError", "worker should stop before credential storage responds");

  key.resolve("test-key");
  assert.equal((await second)[0].insertText, "value");
  assert.deepEqual(
    requests.map((request) => request.auth),
    ["Bearer test-key"],
  );
});

test("a credential read failure skips dispatch and retries on the next completion", async (t) => {
  const { h, suggest, api, requests } = fixture(t);
  const get = t.mock.method(h.ctx.secrets, "get");
  get.mock.mockImplementationOnce(async () => {
    throw Error("private storage failure");
  });
  assert.deepEqual(await suggest(), []);
  assert.equal(requests.length, 0);
  assert.equal(api.status(), "Credential unavailable");
  assert.equal((await suggest())[0].insertText, "value");
  assert.equal(api.status(), "Enabled");
  assert.equal(get.mock.callCount(), 2);
});

test("rotating a credential clears both the cached suggestion and the authorization header", async (t) => {
  const { h, events, requests, suggest } = fixture(t);
  const key = h.settings.secretName(h.settings.settings().base);
  h.keys.set(key, "first");
  assert.equal((await suggest())[0].insertText, "value");
  assert.equal((await suggest())[0].insertText, "value");
  assert.equal(requests.length, 1);

  h.keys.set(key, "second");
  events.secret({ key });
  await suggest();
  h.keys.delete(key);
  events.secret({ key });
  await suggest();
  assert.deepEqual(
    requests.map((r) => r.auth),
    ["Bearer first", "Bearer second", null],
  );
});

test("selected completions supply the prompt prefix and replacement range", async (t) => {
  const { cursor, requests, suggest } = fixture(t);
  const range = { start: cursor, end: cursor, isSingleLine: true, contains: (p) => p === cursor };
  const [item] = await suggest({ text: "row.", range });
  assert.equal(requests[0].prompt, "<|fim_prefix|>return row.<|fim_suffix|><|fim_middle|>");
  assert.equal(item.insertText, "row.value");
  assert.equal(item.range, range);
});

test("an untrusted workspace, an exclusion and a revoked path block even a cached offer", async (t) => {
  const { h, access, requests, suggest } = fixture(t);
  assert.equal((await suggest()).length, 1);
  h.vs.workspace.isTrusted = false;
  assert.deepEqual(await suggest(), []);
  h.vs.workspace.isTrusted = true;
  access.excluded = true;
  assert.deepEqual(await suggest(), []);
  access.excluded = false;
  access.allowed = false;
  assert.deepEqual(await suggest(), []);
  assert.equal(requests.length, 1);
});

test("battery pause blocks dispatch", async (t) => {
  const { api, requests, suggest } = fixture(t, { pauseOnBattery: true });
  await settle();
  assert.equal(api.status(), "Paused on battery");
  assert.deepEqual(await suggest(), []);
  assert.equal(requests.length, 0);
});

test("switching editors warms the new language's model", async (t) => {
  const { h, events, requests } = fixture(t, {
    warmUpModel: true,
    markdown: true,
    languageModels: { markdown: "writer" },
  });
  await settle();
  h.vs.window.activeTextEditor = { document: { languageId: "markdown" } };
  events.focus(h.vs.window.activeTextEditor);
  await settle();
  assert.deepEqual(
    requests.map((r) => r.model),
    ["local", "writer"],
  );
});

test("active edits reach the context index and replace a cached prompt", async (t) => {
  const { doc, events, requests, suggest, edits } = fixture(t);
  await suggest();
  doc.version++;
  doc.getText = () => "result.";
  const change = { rangeOffset: 0, rangeLength: 7, text: "result." };
  events.edit({ document: doc, contentChanges: [change] });
  await suggest();
  assert.deepEqual(edits, [[doc, [change]]]);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].prompt, "<|fim_prefix|>result.<|fim_suffix|><|fim_middle|>");
});

test("changing language in place refreshes the active model and ignores background opens", async (t) => {
  const { doc, events, requests } = fixture(t, {
    markdown: true,
    warmUpModel: true,
    languageModels: { markdown: "writer" },
  });
  await settle();
  events.open({ languageId: "markdown" });
  await settle();
  assert.deepEqual(
    requests.map((r) => r.model),
    ["local"],
  );
  doc.languageId = "markdown";
  events.open(doc);
  await settle();
  assert.deepEqual(
    requests.map((r) => r.model),
    ["local", "writer"],
  );
});

test("file revisits skip requests only when opted in and still authorized", async (t) => {
  for (const variant of [
    "off",
    "hit",
    "closed",
    "edit",
    "secret",
    "model",
    "excluded",
    "revoked",
    "sibling",
    "definition",
  ]) {
    const { h, doc, cursor, events, requests, suggest, access } = fixture(t, {
      crossEditorCache: variant !== "off",
      definitions: true,
    });
    const other = { ...doc, uri: { ...doc.uri, toString: () => "file:///mock/other.go" } };
    const focus = (document) => {
      h.vs.window.activeTextEditor = { document, selection: { active: cursor } };
      events.focus();
    };
    if (variant === "definition")
      access.snippets = [{ name: "other.go", text: "type Other struct {}" }];
    await suggest();
    focus(other);
    await suggest(undefined, other);
    if (variant === "closed") events.closed(doc);
    if (variant === "edit") doc.version++;
    if (variant === "secret") events.secret({});
    if (variant === "model") {
      h.global.model = "other";
      events.config({ affectsConfiguration: () => true });
    }
    if (variant === "sibling") events.edit({ document: doc, contentChanges: [{}] });
    focus(doc);
    if (variant === "excluded") access.excluded = true;
    if (variant === "revoked") access.allowed = false;
    const items = await suggest();
    const blocked = ["excluded", "revoked"].includes(variant);
    assert.equal(items.length, blocked ? 0 : 1, variant);
    assert.equal(requests.length, blocked || variant === "hit" ? 2 : 3, variant);
    if (variant === "model") assert.equal(requests.at(-1).model, "other");
  }
});

test("last completion details work without metrics and use only fixed descriptions", async (t) => {
  const { h, suggest, requests, events } = fixture(t, { metrics: false, model: "private-model" });
  assert.match(await h.invoke("lastCompletion"), /No completion request/);
  await suggest();
  assert.match(await h.invoke("lastCompletion"), /Offered.*New request.*Server finished/);
  await suggest();
  assert.match(await h.invoke("lastCompletion"), /Cached suggestion/);
  assert.equal(requests.length, 1);
  events.secret();
  t.mock.method(globalThis, "fetch", async () => {
    throw new DOMException("private-response", "TimeoutError");
  });
  await suggest();
  assert.match(await h.invoke("lastCompletion"), /Timed out/);
  assert.doesNotMatch(JSON.stringify(h.messages), /private|value|mock|return |\.go/);
});

test("suppression, empty responses and cancellation have separate outcomes", async (t) => {
  const { h, api, suggest, controller } = fixture(t, { metrics: true, completionCache: false });
  let reply = "<|endoftext|>";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ text: reply, finish_reason: "stop" }] }),
  );
  assert.deepEqual(await suggest(), []);
  assert.match(await h.invoke("lastCompletion"), /No insertion.*marker/);
  reply = "";
  assert.deepEqual(await suggest(), []);
  assert.match(await h.invoke("lastCompletion"), /no usable text/);
  assert.equal(api.metricsSnapshot().empty, 1);
  assert.equal(api.metricsSnapshot().suppressed, 1);
  const pending = suggest();
  controller.abort();
  await pending;
  assert.match(await h.invoke("lastCompletion"), /Cancelled/);
});

test("typing through the entire stream counts the consumed suggestion separately", async (t) => {
  const { api, h, doc, cursor, events, controller, suggest } = fixture(t, {
    metrics: true,
    streamHandoff: true,
    resumePartialCompletions: true,
    crossEditorCache: true,
  });
  let finish;
  const body = new ReadableStream({
    start(stream) {
      stream.enqueue(new TextEncoder().encode('data: {"choices":[{"text":"value"}]}\n\n'));
      finish = () => {
        stream.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
        stream.close();
      };
    },
  });
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(body, { headers: { "Content-Type": "text/event-stream" } }),
  );

  const first = suggest();
  await settle();
  assert.equal(api.metricsSnapshot().generatedChars, 5);
  controller.abort();
  assert.deepEqual(await first, []);
  const text = "return value";
  doc.version++;
  doc.lineAt = () => ({ range: { end: text.length } });
  doc.offsetAt = (pos) => (pos === cursor ? text.length : pos);
  doc.getText = () => text;
  events.edit({
    document: doc,
    contentChanges: [{ rangeOffset: 7, rangeLength: 0, text: "value" }],
  });
  const next = suggest(undefined, doc, new AbortController().signal);
  await settle();
  finish();
  assert.deepEqual(await next, []);
  assert.equal(fetch.mock.callCount(), 1);
  const totals = api.metricsSnapshot();
  assert.equal(totals.stream, 1);
  assert.equal(totals.empty, 0);
  assert.equal(totals.suppressed, 0);
  assert.equal(totals.exhausted, 1);
  assert.match(await h.invoke("lastCompletion"), /Reused stream.*Already typed/);
});

test("activation offers setup with autocomplete on or off and prioritizes a due migration", async (t) => {
  const enabled = fixture(t);
  const disabled = fixture(t, { enabled: false });
  const legacy = fixture(t, { markdownModel: "old", enabled: false });
  await settle();
  assert.match(enabled.h.messages.join(" "), /Guided Setup/);
  assert.match(disabled.h.messages.join(" "), /Guided Setup/);
  assert.equal(disabled.h.global.enabled, false);
  assert.deepEqual(disabled.requests, []);
  assert.equal(legacy.h.messages.length, 1);
  assert.match(legacy.h.messages[0], /legacy/);
  assert.doesNotMatch(legacy.h.messages[0], /Guided Setup/);
});

test("activity shows only the actual route and safe details, and clearing it drops pending work", async (t) => {
  const { h, provider, suggest, events, api } = fixture(t, {
    metrics: true,
    languageModels: { go: "coder" },
  });
  const history = provider.runtime.stats.activity;
  const pending = suggest();
  assert.equal(history.rows()[0].outcome, "Pending");
  await pending;
  await suggest();
  assert.deepEqual(
    history.rows().map((r) => [r.model, r.language, r.outcome, r.source]),
    [
      ["coder", "go", "Offered", "Cached suggestion"],
      ["coder", "go", "Offered", "New request"],
    ],
  );
  assert.doesNotMatch(JSON.stringify(history.rows()), /mock|\.go|return |value|localhost/);
  const late = suggest();
  history.clear();
  await late;
  assert.deepEqual(history.rows(), []);
  assert.equal(api.metricsSnapshot().offered, 3);
  assert.match(await h.invoke("lastCompletion"), /Offered/);

  h.global.metrics = false;
  events.config({ affectsConfiguration: () => true });
  await suggest();
  assert.deepEqual(provider.runtime.stats.activity.rows(), []);
  assert.match(await h.invoke("lastCompletion"), /Offered/);
});

test("switching Economy Mode clears old offers and applies the new expiry immediately", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { h, events, suggest, requests } = fixture(t, { economyMode: "moderate" });
  await suggest();
  t.mock.timers.tick(60_000);
  await suggest();
  assert.equal(requests.length, 1);

  h.global.economyMode = "off";
  events.config({ affectsConfiguration: () => true });
  await suggest();
  assert.equal(requests.length, 2);
  t.mock.timers.tick(29_999);
  await suggest();
  assert.equal(requests.length, 2);
  t.mock.timers.tick(1);
  await suggest();
  assert.equal(requests.length, 3);
});

test("Economy rechecks an empty answer on manual retry and forgets it on configuration changes", async (t) => {
  const { api, h, doc, events, provider, cursor, suggest } = fixture(t, {
    metrics: true,
    economyMode: "moderate",
  });
  const calls = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ text: "", finish_reason: "stop" }] }),
  );
  await suggest();
  await suggest();
  assert.equal(calls.mock.callCount(), 1);
  assert.match(await h.invoke("lastCompletion"), /Recent empty result/);
  assert.equal(api.metricsSnapshot().economySkipped, 1);
  provider.instructions.take = () => undefined;
  await provider.provideInlineCompletionItems(
    doc,
    cursor,
    { triggerKind: 1 },
    { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) },
  );
  assert.equal(calls.mock.callCount(), 2);
  await suggest();
  assert.equal(calls.mock.callCount(), 3);
  events.secret();
  await suggest();
  assert.equal(calls.mock.callCount(), 4);
});

test("Economy never caches errors or empty answers with reuse disabled", async (t) => {
  for (const completionCache of [true, false]) {
    const { suggest } = fixture(t, { economyMode: "aggressive", completionCache });
    const calls = t.mock.method(globalThis, "fetch", async () => new Response("", { status: 429 }));
    await suggest();
    calls.mock.mockImplementation(async () =>
      Response.json({ choices: [{ text: "", finish_reason: "stop" }] }),
    );
    await suggest();
    await suggest();
    assert.equal(calls.mock.callCount(), completionCache ? 2 : 3);
  }
});

test("Escape prevents another paid request at the same position without completion caching", async (t) => {
  const { api, h, provider, requests, suggest, doc } = fixture(t, {
    metrics: true,
    economyMode: "moderate",
    completionCache: false,
  });
  const editor = h.vs.window.activeTextEditor;
  editor.selection.isEmpty = true;
  editor.selections = [editor.selection];
  Object.assign(editor.selection.active, { line: 0, character: 7 });
  doc.lineAt = () => ({ text: "return ", range: { end: 7 } });
  await suggest();
  provider.dismiss();
  assert.deepEqual(await suggest(), []);
  assert.match(await h.invoke("lastCompletion"), /Dismissal cooldown/);
  assert.equal(api.metricsSnapshot().economySkipped, 1);
  assert.equal(requests.length, 1);
});

test("Economy checks permissions on reuse and bypasses the automatic delay for a match", async (t) => {
  const { requests, suggest, access, events, doc } = fixture(t, { economyMode: "aggressive" });
  await suggest();
  events.edit({
    document: doc,
    contentChanges: [{ rangeOffset: 7, rangeLength: 0, text: "x".repeat(65) }],
  });
  assert.equal((await suggest())[0].insertText, "value");
  access.allowed = false;
  assert.deepEqual(await suggest(), []);
  assert.equal(requests.length, 1);
});

test("Economy remembers an empty stream handed to a second request at the same cursor", async (t) => {
  const { suggest, h } = fixture(t, { economyMode: "moderate" });
  let respond;
  const pending = new Promise((resolve) => {
    respond = resolve;
  });
  const calls = t.mock.method(globalThis, "fetch", () => pending);
  const first = suggest();
  await settle();
  const second = suggest();
  await settle();
  respond(Response.json({ choices: [{ text: "", finish_reason: "stop" }] }));
  await Promise.all([first, second]);
  assert.match(await h.invoke("lastCompletion"), /Reused stream/);
  assert.deepEqual(await suggest(), []);
  assert.equal(calls.mock.callCount(), 1);
  assert.match(await h.invoke("lastCompletion"), /Recent empty result/);
});

test("moving before the typing delay finishes skips the next automatic request", async (t) => {
  const { h, provider, doc, events, controller, suggest, requests } = fixture(t, {
    economyMode: "moderate",
  });
  await suggest();
  doc.version++;
  doc.getText = () => "return x";
  doc.lineAt = () => ({ text: "return x", range: { end: 8 } });
  events.edit({ document: doc, contentChanges: [{ rangeOffset: 7, rangeLength: 0, text: "x" }] });
  const pending = suggest();
  const destination = { line: 0, character: 3, isEqual: (other) => other === destination };
  const editor = h.vs.window.activeTextEditor;
  editor.selection.active = destination;
  doc.offsetAt = (pos) => (pos === destination ? 3 : pos);
  provider.moved(editor);
  controller.abort();
  await pending;
  const result = await provider.provideInlineCompletionItems(
    doc,
    destination,
    { triggerKind: 0 },
    {
      isCancellationRequested: false,
      onCancellationRequested: () => ({ dispose() {} }),
    },
  );
  assert.deepEqual(result, []);
  assert.equal(requests.length, 1);
  assert.match(await h.invoke("lastCompletion"), /Cursor moved/);
});

test("a sibling Go edit cannot clear a Python dismissal cooldown", async (t) => {
  const { h, provider, events, doc, suggest, requests } = fixture(t, {
    additionalLanguages: true,
    definitions: true,
    completionCache: false,
    economyMode: "moderate",
  });
  doc.languageId = "python";
  doc.fileName = "/mock/a.py";
  doc.uri.fsPath = doc.fileName;
  const editor = h.vs.window.activeTextEditor;
  editor.selection.isEmpty = true;
  editor.selections = [editor.selection];
  Object.assign(editor.selection.active, { line: 0, character: 7 });
  doc.lineAt = () => ({ text: "return ", range: { end: 7 } });
  await suggest();
  provider.dismiss();
  events.edit({ document: { languageId: "go", fileName: "/mock/b.go" }, contentChanges: [{}] });
  await suggest();
  assert.equal(requests.length, 1);
  assert.match(await h.invoke("lastCompletion"), /Dismissal cooldown/);
});

test("a revisit that expires during authorization cannot bypass Economy Mode", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { h, provider, access, cursor, suggest, requests } = fixture(t, {
    economyMode: "moderate",
  });
  await suggest();
  const editor = h.vs.window.activeTextEditor;
  editor.selection.active = { isEqual: () => false };
  provider.moved(editor);
  editor.selection.active = cursor;
  t.mock.timers.tick(119999);
  let authorize;
  access.allowed = new Promise((resolve) => {
    authorize = resolve;
  });
  const pending = suggest();
  await settle();
  t.mock.timers.tick(2);
  authorize(true);
  assert.deepEqual(await pending, []);
  assert.equal(requests.length, 1);
  assert.match(await h.invoke("lastCompletion"), /Cursor moved/);
});

test("cancelling a provider call during the handshake closes it before the handoff window", async (t) => {
  const { h, controller, suggest, requests, provider } = fixture(t, {
    endpoint: "https://api.openai.com/v1",
    allowRemoteEndpoint: true,
    apiMode: "responses",
    model: "gpt-6-luna",
    responsesWebSocket: true,
    metrics: true,
  });
  h.keys.set(h.settings.secretName(h.settings.settings().base), "mock");
  let closed = false;
  let opened = false;
  const original = Object.getOwnPropertyDescriptor(globalThis, "WebSocket");
  class PendingSocket {
    constructor() {
      opened = true;
    }
    close() {
      closed = true;
    }
  }
  Object.defineProperty(globalThis, "WebSocket", { value: PendingSocket, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "WebSocket", original);
    else delete globalThis.WebSocket;
  });
  const result = suggest();
  await settle();
  assert.equal(opened, true);
  controller.abort();
  assert.deepEqual(await result, []);
  await settle();
  assert.equal(closed, true);
  assert.equal(requests.length, 0);
  assert.equal(provider.runtime.stats.price.pricedRequests, 0);
});
