const { test } = require("node:test");
const assert = require("node:assert/strict");
const { host } = require("./host.cjs");
const { load } = require("./load-module.cjs");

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
