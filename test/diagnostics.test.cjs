const { test } = require("node:test");
const assert = require("node:assert/strict");
const { host } = require("./host.cjs");
const { load } = require("./load-module.cjs");

test("diagnostics catch an oversized unsaved buffer even when the file on disk passes", async (t) => {
  const h = host();
  h.ctx.extension.packageJSON = { version: "test" };
  const cfg = h.settings.settings();
  h.vs.workspace.getWorkspaceFolder = () => ({ uri: { fsPath: "/mock" } });
  const original = h.vs.workspace.getConfiguration;
  h.vs.workspace.getConfiguration = (name) =>
    name === "editor" ? { get: () => true } : original(name);
  const { diagnosticReport } = load("diagnostics", {
    "./discovery": h.discovery,
    "./migrations": h.migrations,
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
  h.global.serviceTier = "fast";
  h.global.economyMode = "moderate";
  h.global.responsesWebSocket = true;
  h.global.markdown = true;
  h.global.markdownModel = "private-writer";
  const rt = { ...h.runtime, config: h.settings.settings(), state: "Timed out" };
  const { diagnosticReport } = load("diagnostics", {
    "./discovery": h.discovery,
    "./migrations": h.migrations,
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
  assert.match(report, /responsesWebSocket is inactive/);
  assert.match(report, /Economy Mode \(moderate\).*Trigger Completion/);
  assert.match(report, /openInline.model does not support the selected service tier/);
  Object.assign(rt.config, {
    apiMode: "responses",
    base: "https://api.openai.com/v1",
    allowRemote: true,
  });
  rt.socket = { lastTransport: "HTTPS" };
  assert.doesNotMatch(report, /private-/);
  assert.equal(sent.mock.callCount(), 0);
  h.ctx.secrets.get = async () => "private-key";
  report = await diagnosticReport(h.ctx, rt);
  assert.match(report, /Timed out/);
  assert.match(report, /Last generation transport: HTTPS/);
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

test("diagnostics explain every inactive model locally and check only enabled routes on the server", async (t) => {
  const h = host();
  h.ctx.extension.packageJSON = { version: "test" };
  h.vs.window.activeTextEditor.document.languageId = "python";
  Object.assign(h.global, {
    markdownModel: "private-writer",
    languageModels: { go: "base", python: "private-python", rust: "private-rust" },
    languageSettings: { java: { maxTokens: 40 }, go: { temperature: 0 } },
    goMethodSignatures: true,
    goRelatedTypes: true,
    goMemberValidation: true,
    resumePartialCompletions: true,
    crossEditorCache: true,
    streamHandoff: true,
  });
  const { diagnosticReport } = load("diagnostics", {
    vscode: h.vs,
    "./context": {},
    "./discovery": h.discovery,
    "./migrations": h.migrations,
  });
  const report = () =>
    diagnosticReport(h.ctx, {
      ...h.runtime,
      config: h.settings.settings(),
      state: "Additional languages off",
    });
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [{ id: "base" }] }),
  );
  const result = await report();
  assert.match(result, /languageModels.python is inactive.*openInline.additionalLanguages/);
  assert.match(result, /languageSettings.java is inactive.*openInline.additionalLanguages/);
  assert.doesNotMatch(result, /languageSettings.go is inactive/);
  assert.doesNotMatch(
    result,
    /crossEditorCache|streamHandoff|goMethodSignatures|goRelatedTypes|goMemberValidation|resumePartialCompletions/,
  );
  assert.match(result, /languageModels.rust is inactive.*additionalLanguages/);
  assert.doesNotMatch(result, /languageModels.rust is inactive.*genericLanguages/);
  assert.match(result, /openInline.markdownModel is inactive.*openInline.markdown/);
  assert.match(result, /languageModels.go is listed/);
  assert.doesNotMatch(result, /private-|is absent/);

  h.global.languageModels.markdown = "private-new";
  h.global.code = false;
  h.global.completionCache = false;
  h.global.definitions = false;
  fetch.mock.mockImplementation(async () => {
    throw Error("offline");
  });
  const offline = await report();
  assert.match(offline, /GET \/models failed/);
  assert.match(offline, /languageModels.go is inactive.*openInline.code/);
  assert.match(offline, /languageModels.markdown is inactive/);
  assert.match(offline, /crossEditorCache is inactive.*completionCache/);
  assert.match(offline, /streamHandoff is inactive.*completionCache/);
  assert.match(offline, /goMethodSignatures is inactive.*definitions/);
  assert.match(offline, /goRelatedTypes is inactive.*definitions/);
  assert.match(offline, /goMemberValidation is inactive.*definitions/);
  assert.match(offline, /resumePartialCompletions is inactive.*completionCache/);
  assert.doesNotMatch(offline, /private-|openInline.markdownModel is inactive/);
});

test("diagnostics identify gaps in model coverage even when other languages have a model", async (t) => {
  const h = host();
  h.ctx.extension.packageJSON = { version: "test" };
  h.vs.window.activeTextEditor = undefined;
  const { diagnosticReport } = load("diagnostics", {
    vscode: h.vs,
    "./context": {},
    "./discovery": h.discovery,
    "./migrations": h.migrations,
  });
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: [{ id: "py" }] }),
  );
  const report = () =>
    diagnosticReport(h.ctx, {
      ...h.runtime,
      config: h.settings.settings(),
      state: "Enabled",
    });
  h.global.languageModels = { python: "py" };
  assert.match(await report(), /Select a model/);
  h.global.additionalLanguages = true;
  const listed = await report();
  assert.match(listed, /languageModels.python is listed/);
  assert.match(listed, /No model selected for go, .*rust\./);
  assert.doesNotMatch(listed, /is empty|is absent|No model selected for .*python/);
  fetch.mock.mockImplementationOnce(async () => {
    throw Error("offline");
  });
  const offline = await report();
  assert.match(offline, /GET \/models failed/);
  assert.match(offline, /No model selected for go, .*rust\./);
  h.global.model = "missing";
  assert.match(await report(), /openInline.model is absent/);
});

test("status and diagnostics agree for disabled and unsupported editors without overrides", async (t) => {
  const h = host();
  h.ctx.extension.packageJSON = { version: "test" };
  h.global.model = "base";
  const shared = { vscode: h.vs, "./settings": h.settings };
  const { Runtime } = load("runtime", shared);
  const { diagnosticReport } = load("diagnostics", {
    ...shared,
    "./context": {},
    "./discovery": h.discovery,
    "./migrations": h.migrations,
  });
  const rt = new Runtime(h.ctx.secrets, () => {});
  t.after(() => rt.dispose());
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: [{ id: "base" }] }));
  for (const [language, status] of [
    ["python", "Additional languages off"],
    ["markdown", "Markdown off"],
    ["plaintext", "Language not enabled"],
  ]) {
    h.vs.window.activeTextEditor.document.languageId = language;
    rt.focus();
    const report = await diagnosticReport(h.ctx, rt);
    assert.equal(rt.state, status);
    assert.ok(report.includes("Status: " + status));
    assert.doesNotMatch(report, /Status: Enabled/);
  }
});

test("diagnostics flag only redundant generic entries even offline, without changing settings", async (t) => {
  const h = host();
  h.ctx.extension.packageJSON = { version: "test" };
  h.vs.window.activeTextEditor = undefined;
  h.global.genericLanguages = ["go", "markdown", "python", "typescriptreact", "rust", "ruby"];
  const before = structuredClone(h.global);
  const { diagnosticReport } = load("diagnostics", {
    vscode: h.vs,
    "./context": {},
    "./discovery": h.discovery,
    "./migrations": h.migrations,
  });
  t.mock.method(globalThis, "fetch", async () => {
    throw Error("offline");
  });
  const report = await diagnosticReport(h.ctx, {
    ...h.runtime,
    config: h.settings.settings(),
    state: "Select model",
  });
  assert.match(report, /genericLanguages.*markdown.*openInline.markdown/i);
  assert.match(report, /genericLanguages.*go.*python.*typescriptreact.*rust/);
  assert.doesNotMatch(report, /ruby/);
  assert.match(report, /GET \/models failed/);
  assert.deepEqual(h.global, before);
});

test("diagnostics show migration guidance even when disabled, dismissed or otherwise invalid", async () => {
  const h = host();
  h.ctx.extension.packageJSON = { version: "test" };
  const { diagnosticReport } = load("diagnostics", {
    vscode: h.vs,
    "./context": {},
    "./discovery": h.discovery,
    "./migrations": h.migrations,
  });
  h.global.markdownModel = "private-writer";
  h.vs.window.showInformationMessage = async () => "Don't Show Again";
  await h.migrations.offerMigration(h.ctx.globalState);
  const report = () =>
    diagnosticReport(h.ctx, {
      ...h.runtime,
      state: "Invalid settings",
      settingsIssue: "Invalid endpoint",
    });
  const hint = await report();
  assert.match(hint, /Deprecated setting: openInline.markdownModel/);
  assert.match(hint, /OpenInline: Migrate Deprecated Settings/);
  assert.match(hint, /Invalid endpoint/);
  assert.doesNotMatch(hint, /private-/);
  h.global.languageModels = { markdown: "private-conflict" };
  const conflict = await report();
  assert.match(conflict, /differ.*Review/);
  assert.doesNotMatch(conflict, /private-|Migrate Deprecated Settings/);
  assert.equal(h.global.markdownModel, "private-writer");
  assert.equal(h.global.languageModels.markdown, "private-conflict");
});
