const vs = require("vscode");
const { isDeepStrictEqual } = require("node:util");
const { existsSync } = require("node:fs");
const { writeFile } = require("node:fs/promises");
const { setTimeout: sleep } = require("node:timers/promises");

const cmd = (id, ...args) => vs.commands.executeCommand(id, ...args);
const uri = (file) => vs.Uri.joinPath(vs.workspace.workspaceFolders[0].uri, file);
const mark = (file, text = "ok") => writeFile(uri(file).fsPath, text);
const marked = (file) => existsSync(uri(file).fsPath);
const config = () => vs.workspace.getConfiguration("openInline");

function snapshot(api) {
  if (api.metricsSnapshot) return api.metricsSnapshot();
  // The optional typing benchmark also runs against old, packaged releases.
  const summary = api.metrics();
  if (summary === "off") return;
  const fields = summary.matchAll(/(\w+) (\d+)/g);
  return Object.fromEntries(Array.from(fields, ([, key, value]) => [key, Number(value)]));
}

async function closeEditors() {
  // All documents here belong to the runner's temporary workspace.
  await cmd("editor.action.inlineSuggest.hide");
  for (const doc of vs.workspace.textDocuments) {
    if (doc.isDirty && doc.uri.scheme === "file") {
      await vs.window.showTextDocument(doc);
      await cmd("workbench.action.files.revert");
    }
  }
  await cmd("workbench.action.closeAllEditors");
}

function fixture(extension, server) {
  const api = extension.exports;
  const metrics = () => snapshot(api);
  const state = api.status;
  const original = new Map();
  const mock = server.reset();
  const { requests } = mock;

  function describe() {
    const editor = vs.window.activeTextEditor;
    return JSON.stringify({
      status: state(),
      file: editor?.document.uri.path.split("/").pop(),
      version: editor?.document.version,
      cursor: editor?.selection.active,
      requests: requests.length,
      closed: mock.closed.size,
      metrics: metrics(),
    });
  }

  async function until(check, label, interval = 25, timeout = 5000) {
    const deadline = performance.now() + timeout;
    do {
      if (await check()) return;
      await sleep(interval);
    } while (performance.now() < deadline);
    throw Error("Timed out waiting for " + label);
  }

  async function change(key, value) {
    const previous = config().inspect(key)?.globalValue;
    if (!original.has(key)) original.set(key, previous);
    if (isDeepStrictEqual(previous, value)) return;
    await config().update(key, value, vs.ConfigurationTarget.Global);
    await until(() => isDeepStrictEqual(config().inspect(key)?.globalValue, value), key);
  }

  async function restore() {
    try {
      await closeEditors();
    } finally {
      for (const [key, value] of [...original].reverse()) await change(key, value);
    }
  }

  async function focus(editor, pos) {
    editor.selection = new vs.Selection(pos, pos);
    await cmd("workbench.action.focusActiveEditorGroup");
    await until(
      () => vs.window.activeTextEditor === editor && editor.selection.active.isEqual(pos),
      "editor focus and cursor",
    );
  }

  async function open(file, source) {
    if (source !== undefined) await mark(file, source);
    const doc = await vs.workspace.openTextDocument(uri(file));
    const editor = await vs.window.showTextDocument(doc);
    return { editor, doc };
  }

  async function offer(action, label) {
    const before = metrics().offered;
    await action();
    await until(() => metrics().offered > before, label + " offer");
  }

  async function commit(doc, partial = false) {
    const version = doc.version;
    const action = partial ? "acceptNextWord" : "commit";
    // The provider counter advances before the workbench paints the offer.
    // A command issued before paint is a no-op. Stop at the first edit.
    await until(async () => {
      if (doc.version === version) await cmd("editor.action.inlineSuggest." + action);
      return doc.version !== version;
    }, action);
  }

  return {
    describe,
    change,
    restore,
    until,
    focus,
    open,
    offer,
    commit,
    metrics,
    state,
    mock,
    requests,
    extension,
  };
}

async function runScenario(extension, server, scenario, settings = {}) {
  await mark("scenario", scenario.name);
  const test = fixture(extension, server);
  try {
    for (const [key, value] of Object.entries(settings)) await test.change(key, value);
    await scenario(test);
  } catch (error) {
    throw Error(scenario.name + " — " + error.message + ". Last state " + test.describe(), {
      cause: error,
    });
  } finally {
    await test.restore();
  }
}

module.exports = { cmd, uri, mark, marked, config, snapshot, runScenario };
