const { test } = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate: settle } = require("node:timers/promises");
const { host } = require("./host.cjs");

function wizard(initial = {}, storage) {
  const h = host(storage);
  Object.assign(h.global, initial);
  let pick;
  let saved = 0;
  const reviews = [];
  const modelChoices = [];
  const actions = [];
  h.vs.window.createQuickPick = () =>
    (pick = {
      selectedItems: [],
      onDidHide(fn) {
        this.hide = fn;
      },
      onDidAccept(fn) {
        this.accept = fn;
      },
      show() {
        assert.equal(this.ignoreFocusOut, true);
      },
      dispose() {
        this.closed = true;
      },
    });
  h.vs.window.showQuickPick = async (items, options) => {
    assert.equal(options.ignoreFocusOut, true);
    if (options.title.includes("Review changes")) {
      reviews.push(items);
      const action = actions.shift();
      if (action === undefined) return;
      const row = items.find((r) => r.action === action);
      assert.ok(row, String(action));
      return row;
    }
    const name = modelChoices.shift();
    return items.find((r) => r.label === name);
  };
  h.vs.window.showInputBox = async ({ validateInput, ignoreFocusOut }) => {
    assert.equal(ignoreFocusOut, true);
    assert.ok(validateInput("bad\nid"));
    return h.inputs.shift();
  };
  h.register({ setupSaved: () => saved++ });
  const run = h.invoke("guidedSetup");
  async function choose(...keys) {
    for (const key of keys) {
      assert.ok(pick && !pick.closed, "no visible picker for " + key);
      const row = pick.items.find((r) => r.action === key);
      assert.ok(row, "missing row " + key);
      pick.selectedItems = [row];
      pick.accept();
      await settle();
    }
  }
  return {
    ...h,
    run,
    choose,
    reviews,
    actions,
    modelChoices,
    picker: () => pick,
    saved: () => saved,
  };
}

test("setup stages explicit changes, restores skipped steps and preserves existing preferences", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected network");
  });
  const h = wizard({
    metrics: true,
    crossEditorCache: true,
    model: "base",
    languageModels: { go: "fast" },
  });
  h.workspace.markdown = true;
  assert.equal(h.picker().totalSteps, 4);
  assert.match(h.picker().title, /Loopback/);
  assert.match(
    h.picker().items.find((r) => r.action === "resumePartialCompletions").description,
    /Off.*Recommended/,
  );
  await h.choose(
    "resumePartialCompletions",
    "streamHandoff",
    "next",
    "definitions",
    "skip",
    "markdown",
    "next",
    "showModelInStatusBar",
  );
  assert.equal(h.picker().step, 4);
  assert.equal(h.global.markdown, undefined);
  assert.equal(h.global.resumePartialCompletions, undefined);
  h.actions.push(0, "apply");
  await h.choose("next");
  assert.equal(h.picker().step, 1);
  await h.choose("streamHandoff", "next", "next", "next", "next");
  await h.run;
  assert.deepEqual(
    h.reviews[1].map((r) => r.label),
    [
      "Resume Partial Completions",
      "Markdown",
      "Show Model in Status Bar",
      "Apply changes",
      "Apply and check connection",
      "Back",
    ],
  );
  assert.deepEqual(h.global, {
    metrics: true,
    crossEditorCache: true,
    model: "base",
    languageModels: { go: "fast" },
    resumePartialCompletions: true,
    markdown: true,
    showModelInStatusBar: true,
  });
  assert.equal(h.saved(), 1);
  assert.equal(fetch.mock.callCount(), 0);
});

test("Esc during a page or review discards all pending edits", async () => {
  for (const stop of ["page", "review"]) {
    const h = wizard();
    await h.choose("warmUpModel", "next", "goRelatedTypes", "next", "markdown");
    if (stop === "page") h.picker().hide();
    if (stop === "review") await h.choose("next", "next");
    await h.run;
    assert.deepEqual(h.global, {});
    assert.deepEqual(h.messages, []);
    assert.equal(h.saved(), 0);
  }
});

test("Esc backs out of model entry and selection without dropping the draft", async () => {
  const h = wizard({ model: "initial" });
  await h.choose("warmUpModel", "next", "next", "markdown");

  h.modelChoices.push("Default model", "Model for markdown");
  h.inputs.push(undefined, "writer");
  await h.choose("models");
  assert.equal(h.picker().step, 3);
  assert.deepEqual(h.modelChoices, []);

  await h.choose("models");
  assert.equal(h.picker().step, 3);
  assert.deepEqual(h.global, { model: "initial" });

  h.actions.push("apply");
  await h.choose("next", "next");
  await h.run;
  assert.deepEqual(h.global, {
    model: "initial",
    warmUpModel: true,
    markdown: true,
    languageModels: { markdown: "writer" },
  });
});

test("prerequisites hide dependents without turning them on or clearing saved choices", async () => {
  const h = wizard({
    definitions: false,
    completionCache: false,
    streamHandoff: true,
    code: false,
    apiMode: "responses",
  });
  const has = (key) => h.picker().items.some((row) => row.action === key);
  assert.ok(!has("resumePartialCompletions") && !has("warmUpModel"));
  await h.choose("completionCache", "resumePartialCompletions", "completionCache", "next");
  assert.ok(!has("goRelatedTypes"));
  await h.choose("next");
  assert.ok(!has("additionalLanguages"));
  h.actions.push("finish");
  await h.choose("next", "next");
  await h.run;
  assert.deepEqual(
    h.reviews[0].map((r) => r.action),
    ["finish", "check", "back"],
  );
  assert.equal(h.global.streamHandoff, true);
  assert.equal(h.saved(), 0);
});

test("remote setup shows only the host, grants no access and makes Go context an explicit choice", async () => {
  const h = wizard({
    endpoint: "https://example.org/private/api",
    allowRemoteEndpoint: true,
    definitions: false,
  });
  await h.choose("next", "definitions");
  assert.match(h.picker().title, /Remote HTTPS.*example.org/);
  assert.doesNotMatch(h.picker().title, /private/);
  for (const row of h.picker().items) assert.doesNotMatch(row.description ?? "", /Recommended/);
  assert.match(h.picker().items[0].detail, /remote server/);
  await h.choose("goRelatedTypes", "back", "next", "skip", "skip", "skip");
  await h.run;
  assert.deepEqual(h.global, {
    endpoint: "https://example.org/private/api",
    allowRemoteEndpoint: true,
    definitions: false,
  });
});

test("offline model choices preserve unrelated routes and never enable a language", async (t) => {
  const h = wizard({
    model: "base",
    markdownModel: "legacy",
    languageModels: { markdown: "writer", go: " fast " },
  });
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw Error("no server");
  });
  h.modelChoices.push("Model for markdown", "Model for python", "Default model");
  h.inputs.push("", " python-id ", "new-default");
  h.actions.push("apply");
  await h.choose("skip", "skip", "models", "models", "models", "next", "next");
  await h.run;
  assert.deepEqual(h.global, {
    model: "new-default",
    markdownModel: "legacy",
    languageModels: { go: " fast ", python: "python-id" },
  });
  const markdown = h.reviews[0].find((row) => row.label === "Model for markdown");
  assert.equal(markdown.detail, "writer → Legacy · legacy");
  assert.equal(fetch.mock.callCount(), 0);
});

test("a different server or a concurrent edit stops writes and reports the conflict", async () => {
  for (const during of [false, true]) {
    const h = wizard();
    await h.choose("resumePartialCompletions", "warmUpModel", "next", "next", "markdown", "next");
    const config = h.vs.workspace.getConfiguration("openInline");
    const update = config.update;
    h.vs.workspace.getConfiguration = () => config;
    if (during)
      config.update = async (...args) => {
        assert.equal(h.setup.savingSetup(), true);
        await update(...args);
        h.global.markdown = false;
      };
    else h.global.endpoint = "http://localhost:9000/v1";
    h.actions.push("apply");
    await h.choose("next");
    await h.run;
    assert.equal(h.global.resumePartialCompletions, during ? true : undefined);
    assert.equal(h.global.markdown, during ? false : undefined);
    assert.equal(h.global.warmUpModel, undefined);
    assert.match(h.messages.at(-1), /settings changed/);
    assert.equal(h.setup.savingSetup(), false);
    assert.equal(h.saved(), 0);
  }
});

test("a rejected settings write never reports success or leaks the exception", async () => {
  const h = wizard();
  const config = h.vs.workspace.getConfiguration("openInline");
  config.update = async () => {
    throw Error("private");
  };
  h.vs.workspace.getConfiguration = () => config;
  h.actions.push("apply");
  await h.choose("skip", "skip", "skip", "metrics", "next");
  await h.run;
  assert.match(h.messages[0], /couldn’t save/);
  assert.doesNotMatch(h.messages[0], /private/);
  assert.equal(h.saved(), 0);
});

test("no invitation repeats immediately and only an explicit choice opens setup", async () => {
  for (const action of [undefined, "Not Now", "Don't Show Again", "Guided Setup"]) {
    const storage = new Map();
    const h = host(storage);
    h.vs.window.showInformationMessage = async (text, ...options) => {
      h.messages.push(text);
      assert.ok(options.includes("Guided Setup"));
      return action;
    };
    await h.setup.offerSetup(h.ctx.globalState);
    const next = host(storage);
    await next.setup.offerSetup(next.ctx.globalState);
    assert.equal(h.messages.length, 1);
    assert.equal(next.messages.length, 0);
    assert.deepEqual(h.calls, action === "Guided Setup" ? [["openInline.guidedSetup"]] : []);
    assert.deepEqual(h.global, {});
  }
});

test("custom templates without a context slot explain why Go options are unavailable", async () => {
  const h = wizard({ template: "custom", customTemplate: "{{prefix}}{{suffix}}" });
  await h.choose("next");
  assert.match(h.picker().placeholder, /\{\{context\}\}/);
  assert.ok(
    !h.picker().items.some(({ action }) => action === "definitions" || action === "goRelatedTypes"),
  );
  h.picker().hide();
  await h.run;
});

test("a skipped language page discards model edits and never enables remote access", async () => {
  const h = wizard({ model: "original" });
  h.modelChoices.push("Default model", "Model for go");
  h.inputs.push("unused", "other");
  h.actions.push("apply");
  await h.choose("skip", "next", "markdown", "models", "models", "skip", "metrics", "next");
  await h.run;
  assert.deepEqual(h.global, { model: "original", metrics: true });
});

test("warm-up is enabled last and only after the selected routes are saved", async () => {
  const h = wizard();
  const config = h.vs.workspace.getConfiguration("openInline");
  const update = config.update;
  const writes = [];
  config.update = async (key, ...rest) => {
    assert.equal(h.setup.savingSetup(), true);
    writes.push(key);
    await update(key, ...rest);
  };
  h.vs.workspace.getConfiguration = () => config;
  h.modelChoices.push("Model for markdown");
  h.inputs.push("writer");
  h.actions.push("apply");
  await h.choose("warmUpModel", "next", "next", "markdown", "models", "next", "next");
  await h.run;
  assert.deepEqual(writes, ["languageModels", "markdown", "warmUpModel"]);
  assert.equal(h.saved(), 1);
  assert.equal(h.setup.savingSetup(), false);
});

test("Rust uses the shared language switch and preserves the generic list", async () => {
  for (const genericLanguages of [[], ["ruby"], ["rust", "ruby"]]) {
    const h = wizard({ genericLanguages });
    await h.choose("skip", "skip");
    const languages = h.picker().items.find((row) => row.action === "additionalLanguages");
    assert.match(languages.detail, /Rust/);
    assert.ok(!h.picker().items.some((row) => row.action === "rust"));
    h.modelChoices.push("Model for rust");
    h.inputs.push("rust-model");
    await h.choose("models");
    assert.equal(
      h.picker().items.find((row) => row.action === "additionalLanguages").description,
      "Off",
    );
    h.actions.push("apply");
    await h.choose("additionalLanguages", "next", "next");
    await h.run;
    assert.deepEqual(h.global, {
      additionalLanguages: true,
      genericLanguages,
      languageModels: { rust: "rust-model" },
    });
    assert.match(h.reviews[0].find((row) => row.label === "Additional Languages").detail, /Rust/);
  }
});

test("settings can be prepared with Autocomplete off without re-enabling suggestions or warm-up", async () => {
  const h = wizard({ enabled: false, warmUpModel: true });
  assert.equal(h.picker().items[0].action, "enabled");
  assert.equal(h.picker().items[0].description, "Off");
  h.actions.push("apply");
  await h.choose("next", "goRelatedTypes", "next", "markdown", "next", "next");
  await h.run;
  assert.deepEqual(h.global, {
    enabled: false,
    warmUpModel: true,
    goRelatedTypes: true,
    markdown: true,
  });
  assert.equal(h.reviews[0].find((r) => r.action === "apply").detail, undefined);
});

test("Autocomplete turns off first and on last, after route and privacy settings are saved", async () => {
  for (const enabled of [true, false]) {
    const h = wizard({ enabled });
    const config = h.vs.workspace.getConfiguration("openInline");
    const update = config.update;
    const writes = [];
    config.update = async (key, ...args) => {
      writes.push(key);
      await update(key, ...args);
    };
    h.vs.workspace.getConfiguration = () => config;
    h.actions.push("apply");
    await h.choose(
      "enabled",
      "warmUpModel",
      "next",
      "definitions",
      "next",
      "markdown",
      "next",
      "next",
    );
    await h.run;
    assert.equal(h.global.enabled, !enabled);
    const autocomplete = h.reviews[0].find((row) => row.label === "Autocomplete");
    assert.equal(autocomplete.description, enabled ? "On → Off" : "Off → On");
    assert.equal(writes.at(enabled ? 0 : -1), "enabled");
  }
});

test("failed saves cannot enable a paused profile before review choices are written", async () => {
  const h = wizard({ enabled: false });
  const config = h.vs.workspace.getConfiguration("openInline");
  const update = config.update;
  config.update = async (key, ...args) => {
    if (key === "markdown") throw Error("storage unavailable");
    await update(key, ...args);
  };
  h.vs.workspace.getConfiguration = () => config;
  h.actions.push("apply");
  await h.choose("enabled", "next", "next", "markdown", "next", "next");
  await h.run;
  assert.deepEqual(h.global, { enabled: false });
  assert.match(h.messages.at(-1), /couldn’t save/);
});

test("opening setup manually cancels a pending reminder, including a late Not Now click", async () => {
  const key = "guidedSetup.invitation";
  for (const pending of [false, true]) {
    const storage = new Map();
    const h = host(storage);
    const choice = Promise.withResolvers();
    h.vs.window.showInformationMessage = () => choice.promise;
    const invitation = h.setup.offerSetup(h.ctx.globalState);
    await settle();
    if (!pending) {
      choice.resolve("Not Now");
      await invitation;
      assert.ok(storage.get(key) > Date.now());
    }
    const manual = wizard({}, storage);
    manual.picker().hide();
    await manual.run;
    choice.resolve("Not Now");
    await invitation;
    assert.equal(storage.get(key), "opened");
  }
});

test("setup warns before enabling unconfigured languages and offers a route back to model entry", async () => {
  const h = wizard({ enabled: false, languageModels: { go: "coder" } });
  h.actions.push(2, "apply");
  await h.choose("enabled", "next", "next", "markdown", "next", "next");
  const warning = h.reviews[0][0];
  assert.match(warning.label, /No model selected for markdown/);
  assert.equal(h.picker().step, 3);
  assert.equal(h.global.enabled, false);
  h.modelChoices.push("Model for markdown");
  h.inputs.push("writer");
  await h.choose("models", "next", "next");
  await h.run;
  assert.ok(!h.reviews[1].some((row) => row.label.includes("warning")));
  assert.deepEqual(h.global.languageModels, { go: "coder", markdown: "writer" });
  assert.equal(h.global.enabled, true);
});

test("review uses enabled languages and legacy fallback rather than requiring a default", async () => {
  for (const [initial, warning] of [
    [{}, true],
    [{ languageModels: { python: "unused" } }, true],
    [{ languageModels: { go: "coder" } }, false],
    [{ code: false, markdown: true, markdownModel: "writer" }, false],
    [{ enabled: false }, false],
  ]) {
    const h = wizard(initial);
    h.actions.push("finish");
    await h.choose("next", "next", "next", "next");
    await h.run;
    assert.equal(
      h.reviews[0].some((row) => row.label.includes("warning")),
      warning,
    );
    assert.deepEqual(h.global, initial);
  }
});

test("an explicit model check runs once after saving, or without edits, even while paused", async (t) => {
  for (const change of [true, false]) {
    const h = wizard({ model: "coder", enabled: false });
    const fetch = t.mock.method(globalThis, "fetch", async () =>
      Response.json({ data: [{ id: "coder" }] }),
    );
    h.actions.push("check");
    await h.choose("next", "next", "next");
    if (change) await h.choose("metrics");
    await h.choose("next");
    await h.run;
    assert.equal(h.saved(), Number(change));
    assert.equal(h.global.enabled, false);
    assert.equal(fetch.mock.callCount(), 1);
    const [url, init] = fetch.mock.calls[0].arguments;
    assert.equal(url, "http://127.0.0.1:8000/v1/models");
    assert.equal(init.method ?? "GET", "GET");
    assert.equal(init.body, undefined);
    assert.match(h.messages.at(-1), /configured model is listed/);
    fetch.mock.restore();
  }
});

test("the optional check never contacts a changed endpoint or runs after a failed save", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected");
  });
  for (const conflict of [true, false]) {
    const h = wizard({ model: "coder" });
    await h.choose("next", "next", "next");
    if (conflict) h.global.endpoint = "http://localhost:9000/v1";
    else {
      await h.choose("metrics");
      const config = h.vs.workspace.getConfiguration("openInline");
      config.update = async () => {
        throw Error("write failed");
      };
      h.vs.workspace.getConfiguration = () => config;
    }
    h.actions.push("check");
    await h.choose("next");
    await h.run;
    assert.equal(h.saved(), 0);
    assert.match(h.messages.at(-1), /settings changed|couldn’t save/);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("connection failure leaves the reviewed settings saved and autocomplete paused", async (t) => {
  const h = wizard({ model: "coder", enabled: false, metrics: false });
  t.mock.method(globalThis, "fetch", async () => new Response("private details", { status: 503 }));
  h.actions.push("check");
  await h.choose("next", "next", "next", "metrics", "next");
  await h.run;
  assert.equal(h.saved(), 1);
  assert.equal(h.global.enabled, false);
  assert.equal(h.global.metrics, true);
  assert.match(h.messages.at(-1), /503/);
  assert.doesNotMatch(h.messages.at(-1), /private details/);
});

test("additional definitions need explicit consent and remain separate from Go definitions", async () => {
  const h = wizard({ definitions: false });
  await h.choose("next", "next");
  const has = () => h.picker().items.some((row) => row.action === "additionalDefinitions");
  assert.equal(has(), false);
  await h.choose("additionalLanguages");
  assert.equal(has(), true);
  await h.choose("additionalDefinitions", "additionalLanguages", "additionalLanguages");
  h.actions.push("apply");
  await h.choose("next", "next");
  await h.run;
  assert.deepEqual(h.global, { definitions: false, additionalLanguages: true });
});

test("Economy Mode cycles in place and only applies after review", async () => {
  const h = wizard({ model: "sample" });
  const cacheDetail = () => h.picker().items.find((row) => row.action === "completionCache").detail;
  assert.match(cacheDetail(), /8 suggestions.*30 seconds/);
  await h.choose("economyMode");
  assert.match(cacheDetail(), /32 suggestions.*2 minutes/);
  await h.choose("economyMode");
  assert.match(cacheDetail(), /64 suggestions.*2 minutes/);
  assert.equal(h.picker().items.find((x) => x.action === "economyMode").description, "aggressive");
  await h.choose("skip", "back");
  assert.equal(h.picker().items.find((x) => x.action === "economyMode").description, "off");
  assert.match(cacheDetail(), /8 suggestions.*30 seconds/);
  h.actions.push("apply");
  await h.choose("economyMode", "next", "next", "next", "next");
  await h.run;
  assert.equal(h.global.economyMode, "moderate");
  assert.equal(h.global.crossEditorCache, undefined);
  assert.equal(h.global.resumePartialCompletions, undefined);
  const review = h.reviews[0].find((x) => x.label === "Economy Mode");
  assert.match(review.description, /off → moderate/);
  assert.match(review.detail, /32 suggestions.*2 minutes/);
});
