const assert = require("node:assert/strict");
const { load } = require("./load-module.cjs");
const manifest = require("../package.json");

function host(storage = new Map()) {
  const commands = {};
  const global = {};
  const workspace = {};
  const keys = new Map();
  const messages = [];
  const calls = [];
  const inputs = [];
  const subscriptions = [];
  const vs = {
    Uri: { joinPath: (root, name) => new URL(name, root) },
    env: {},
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
          if (value === undefined) delete global[key];
          else global[key] = value;
        },
      }),
    },
    window: {
      activeTextEditor: { document: { languageId: "go" } },
      createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }),
      setStatusBarMessage: (m) => messages.push(m),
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
    extensionUri: new URL("file:///extensions/openinline/"),
    extension: { id: "test.openinline", packageJSON: manifest },
    subscriptions,
    globalState: {
      get: (key, fallback) => storage.get(key) ?? fallback,
      update: async (key, value) => storage.set(key, structuredClone(value)),
    },
    secrets: {
      get: async (k) => keys.get(k),
      store: async (k, v) => keys.set(k, v),
      delete: async (k) => keys.delete(k),
    },
  };
  const settings = load("settings", { vscode: vs });
  const migrations = load("migrations", { vscode: vs, "./settings": settings });
  const discovery = load("discovery", { "./settings": settings });
  const shared = {
    vscode: vs,
    "./settings": settings,
    "./quickSettings": load("quickSettings", { vscode: vs }),
  };
  const setup = load("guidedSetup", shared);
  const notifications = load("notifications", {
    vscode: vs,
    "./settings": settings,
    "./guidedSetup": setup,
    "./migrations": migrations,
  });
  const { registerCommands } = load("commands", {
    ...shared,
    "./migrations": migrations,
    "./guidedSetup": setup,
    "./modelCommands": load("modelCommands", { ...shared, "./discovery": discovery }),
  });
  const invoke = (id) => commands["openInline." + id]();
  const runtime = {
    configurationSignal: new AbortController().signal,
    connection: (state) => calls.push(state),
  };
  return {
    settings,
    discovery,
    migrations,
    setup,
    notifications,
    registerCommands,
    register(overrides = {}) {
      registerCommands(ctx, {
        runtime,
        setupSaved() {},
        stats: () => calls.push("dashboard"),
        cancelPending() {},
        setGoal() {},
        acceptPortion() {},
        undoPortion() {},
        completeOnce() {},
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

module.exports = { host };
