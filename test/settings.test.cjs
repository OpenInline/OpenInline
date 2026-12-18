const { test } = require("node:test");
const assert = require("node:assert/strict");
const { host } = require("./host.cjs");
const manifest = require("../package.json");

test("every contributed option is machine-scoped and uses the schema default", () => {
  const h = host(),
    cfg = h.settings.settings(),
    props = manifest.contributes.configuration.properties;
  for (const [name, s] of Object.entries(props)) {
    assert.equal(s.scope, "machine");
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
    apiMode: "anthropic",
    serviceTier: "ultrafast",
    responsesWebSocket: true,
    endpoint: "https://example.invalid/v1",
    code: false,
    markdown: true,
    markdownModel: "workspace-model",
    markdownMaxTokens: 900,
    languageSettings: { go: { context: "extended", maxTokens: 900 } },
    additionalLanguages: true,
    genericLanguages: ["rust"],
    allowRemoteEndpoint: true,
    metrics: true,
    metricsHistorySize: 40,
    showWhatsNew: false,
    showModelInStatusBar: true,
    model: "x",
  });
  assert.deepEqual(h.settings.settings(), cfg);
  for (const bad of [
    { serviceTier: "turbo" },
    { responsesWebSocket: 1 },
    { exclude: [null] },
    { markdown: "true" },
    { markdownModel: false },
    { markdownMaxTokens: 1.5 },
    { metricsHistorySize: 1.5 },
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

test("language settings use the global limits and reject unknown keys without disclosing values", () => {
  const h = host();
  const props = manifest.contributes.configuration.properties;
  const overrides = Object.values(props["openInline.languageSettings"].patternProperties)[0];
  for (const [key, spec] of Object.entries(overrides.properties)) {
    const global = props["openInline." + key];
    for (const field of ["type", "enum", "minimum", "maximum"]) {
      assert.deepEqual(spec[field], global[field], key);
    }
    const valid = spec.enum ?? [spec.minimum, spec.maximum];
    for (const value of valid) {
      h.global.languageSettings = { go: { [key]: value } };
      assert.equal(h.settings.settings().languageSettings.go[key], value);
    }
    for (const value of [
      null,
      true,
      NaN,
      "private-value",
      ...(spec.enum ? [] : [spec.maximum + 1]),
    ]) {
      h.global.languageSettings = { go: { [key]: value } };
      assert.throws(
        () => h.settings.settings(),
        (error) =>
          error.message.includes("languageSettings.go." + key) &&
          !error.message.includes("private-value"),
      );
    }
  }
  for (const invalid of [
    null,
    [],
    { go: null },
    { go: [] },
    { "*": {} },
    { go: { maxTokens: 0.5 } },
    { go: { model: "x" } },
    { go: { endpoint: "private" } },
    { go: { definitions: true } },
    { go: { constructor: 3 } },
    JSON.parse('{"__proto__":{}}'),
  ]) {
    h.global.languageSettings = invalid;
    assert.throws(() => h.settings.settings(), /openInline.languageSettings/);
  }
});

test("the deprecated Markdown setting is a fallback only when the map has no entry", () => {
  const spec = manifest.contributes.configuration.properties["openInline.markdownModel"];
  assert.match(spec.deprecationMessage, /openInline\.languageModels/);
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
  h.global.languageModels = { markdown: "new-writer" };
  assert.equal(modelFor(settings(), "markdown"), "new-writer");
  h.global.languageModels = {};
  h.global.model = "";
  assert.equal(modelFor(settings(), "markdown"), "writer");
  assert.equal(modelFor(settings(), "go"), "");
});

test("upgrade with missing contributions uses packaged defaults and validates explicit user overrides", () => {
  const h = host();
  const missing = new Set([
    "apiMode",
    "serviceTier",
    "responsesWebSocket",
    "code",
    "markdown",
    "markdownMaxTokens",
    "markdownModel",
    "languageModels",
    "showModelInStatusBar",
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

test("model settings reject embedded controls without exposing IDs, while preserving user padding", () => {
  const h = host();
  for (const key of ["model", "markdownModel", "languageModels"]) {
    const spec = manifest.contributes.configuration.properties["openInline." + key];
    const rule = key === "languageModels" ? Object.values(spec.patternProperties)[0] : spec;
    const pattern = new RegExp(rule.pattern);
    assert.equal(pattern.test(""), key !== "languageModels");
    assert.ok(pattern.test("  local model  "));
    for (const bad of [
      "private\nid",
      "private\tid",
      "private\u0085id",
      "private\u2028id",
      "private\u2029id",
    ]) {
      assert.ok(!pattern.test(bad));
      h.global[key] = key === "languageModels" ? { go: bad } : bad;
      assert.throws(
        () => h.settings.settings(),
        (err) => err.message.includes("openInline." + key) && !err.message.includes("private"),
      );
    }
    h.global[key] = key === "languageModels" ? { go: "  local model  " } : "  local model  ";
    const cfg = h.settings.settings();
    assert.equal(key === "languageModels" ? cfg.languageModels.go : cfg[key], "local model");
  }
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
