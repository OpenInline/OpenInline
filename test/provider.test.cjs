const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./load-module.cjs");

// Pause SecretStorage between eligibility and dispatch. The provider still
// uses its production request planner, document reader and stream session.
function fixture() {
  const text = "return ";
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
  const cursor = { isEqual: (position) => position === cursor };
  const editor = { document: doc, selection: { active: cursor } };
  const keyRequested = Promise.withResolvers();
  const key = Promise.withResolvers();
  const requests = [];
  const { Provider } = load("provider", {
    vscode: {
      InlineCompletionTriggerKind: { Invoke: 1 },
      window: { activeTextEditor: editor },
      workspace: {
        isTrusted: true,
        getWorkspaceFolder: () => ({ uri: { fsPath: "/mock", toString: () => "file:///mock" } }),
      },
      Range: class {
        constructor(start, end) {
          this.start = start;
          this.end = end;
        }
      },
      InlineCompletionItem: class {
        constructor(insertText) {
          this.insertText = insertText;
        }
      },
    },
    "./settings": { secretName: () => "synthetic" },
    "./runtime": {
      Runtime: class {
        config = {
          enabled: true,
          autoTrigger: true,
          code: true,
          model: "local",
          languageModels: {},
          template: "qwen",
          context: "compact",
          completionCache: true,
        };
        start() {
          return () => {};
        }
      },
    },
    "./context": { ContextIndex: class {}, excluded: () => false },
    "./instructions": { Instructions: class {} },
    "./scope": { permitted: async () => true },
    "./generation": {
      async runRequest(_server, _options, prompt) {
        requests.push(prompt);
        return "value";
      },
    },
  });

  const provider = new Provider({
    get() {
      keyRequested.resolve();
      return key.promise;
    },
  });
  const controller = new AbortController();
  const token = {
    get isCancellationRequested() {
      return controller.signal.aborted;
    },
    onCancellationRequested(listener) {
      controller.signal.addEventListener("abort", listener);
      return { dispose: () => controller.signal.removeEventListener("abort", listener) };
    },
  };
  const result = provider.provideInlineCompletionItems(doc, cursor, { triggerKind: 0 }, token);
  return { doc, controller, keyRequested, key, requests, result };
}

test("the provider rechecks cancellation and document freshness after reading a key", async () => {
  for (const change of ["none", "cancel", "edit", "close"]) {
    const { doc, controller, keyRequested, key, requests, result } = fixture();
    await keyRequested.promise;
    if (change === "cancel") controller.abort();
    if (change === "edit") doc.version++;
    if (change === "close") doc.isClosed = true;
    key.resolve(undefined);

    const items = await result;
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(requests.length, change === "none" ? 1 : 0, change);
    assert.deepEqual(
      items.map((item) => item.insertText),
      change === "none" ? ["value"] : [],
      change,
    );
  }
});
