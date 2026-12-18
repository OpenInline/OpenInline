const { test } = require("node:test");
const assert = require("node:assert/strict");
const { planRequest, snapshotFor } = require("../out/request");

const config = {
  code: true,
  model: "coder",
  languageModels: {},
  maxTokens: 128,
  markdown: true,
  markdownModel: "writer",
  markdownMaxTokens: 24,
  completionCache: true,
  definitions: true,
  apiMode: "fim",
  template: "qwen",
};

const file = { folder: "file:///src", uri: "file:///src/p.go", language: "go", version: 4 };
const view = { left: "return ", right: "\n}", generation: 2, whole: true, start: 0 };

test("selected text belongs to the prompt and scopes reuse to that selection", () => {
  const plan = planRequest(config, "go", "record");
  const snapshot = snapshotFor(view, file, plan.selectedText);

  assert.equal(snapshot.left, "return record");
  assert.equal(snapshot.right, view.right);
  assert.equal(snapshot.historyVersion, undefined);
  assert.equal(plan.lookup, false);
  assert.equal(plan.offerGuard, false);
  assert.equal(
    plan.prompt(snapshot, [], "p.go"),
    "<|fim_prefix|>return record<|fim_suffix|>\n}\n<|fim_middle|>",
  );

  const plain = snapshotFor(view, file);
  assert.notEqual(snapshot.scope, plain.scope);
  assert.notEqual(snapshotFor(view, file, "").scope, plain.scope);
  assert.equal(planRequest(config, "go", "").lookup, false);
});

test("only a whole document supports exact revisits across versions and distant edits", () => {
  const whole = snapshotFor(view, file);
  const edited = { ...view, generation: view.generation + 1 };
  assert.equal(whole.historyVersion, 0);
  assert.equal(whole.scope, snapshotFor(edited, file).scope);

  const partial = { ...view, whole: false, start: 1024 };
  const bounded = snapshotFor(partial, file);
  assert.equal(bounded.historyVersion, file.version);
  assert.notEqual(bounded.scope, snapshotFor({ ...partial, generation: 3 }, file).scope);
  assert.notEqual(bounded.scope, snapshotFor({ ...partial, start: 2048 }, file).scope);
  for (const change of [
    { folder: "file:///" },
    { uri: "file:///src/b.go" },
    { language: "rust" },
  ]) {
    assert.notEqual(bounded.scope, snapshotFor(partial, { ...file, ...change }).scope);
  }
});

test("one-time instructions bypass reuse and leave the real gap unchanged", () => {
  const plan = planRequest(config, "go", undefined, { instruction: "Use the last entry" });
  const gap = Object.freeze({ left: "return ", right: "\n}" });
  assert.equal(plan.reuse, false);
  assert.equal(plan.lookup, true);
  assert.equal(plan.offerGuard, true);
  assert.match(plan.prompt(gap, [], "p.go"), /\/\/ Use the last entry\nreturn /);
  assert.equal(planRequest(config, "go").reuse, true);
});

test("a one-time model cannot enable an unassigned language or reuse another request", () => {
  const cfg = {
    ...config,
    languageModels: { go: "current" },
    languageSettings: { go: { maxTokens: 36 } },
  };
  const once = (c) => planRequest(c, "go", undefined, undefined, "other");
  assert.equal(once(cfg).options.model, "other");
  assert.equal(once(cfg).options.maxTokens, 36);
  assert.equal(once(cfg).reuse, false);
  assert.equal(planRequest(cfg, "go").options.model, "current");
  assert.equal(once({ ...cfg, code: false }), undefined);
  assert.equal(once({ ...cfg, model: "", languageModels: {} }), undefined);
});

test("Go context lookup requires a prompt that can carry snippets", () => {
  const cfg = { ...config, template: "custom", customTemplate: "{{prefix}}{{suffix}}" };
  assert.equal(planRequest(cfg, "go").lookup, false);
  cfg.customTemplate = "{{context}}{{prefix}}{{suffix}}";
  assert.equal(planRequest(cfg, "go").lookup, true);
  assert.equal(planRequest({ ...cfg, definitions: false }, "go").lookup, false);

  cfg.apiMode = "responses";
  cfg.customTemplate = "";
  const plan = planRequest(cfg, "go");
  const prompt = plan.prompt(view, [{ name: "a.go", text: "type Item int" }], "p.go");
  assert.equal(plan.lookup, true);
  assert.ok(prompt.input.includes("a.go\ntype Item int"));
  assert.ok(prompt.input.includes(view.left + prompt.marker + view.right));
  const claude = planRequest({ ...cfg, apiMode: "anthropic" }, "go");
  assert.equal(claude.lookup, true);
  assert.deepEqual(claude.prompt(view, [{ name: "a.go", text: "type Item int" }], "p.go"), prompt);
});

test("Markdown overrides stay local to that request and respect language switches", () => {
  const cfg = Object.freeze({ ...config, apiMode: "responses" });
  const plan = planRequest(cfg, "markdown", undefined, { example: "A short abstract." });
  assert.equal(plan.options.model, "writer");
  assert.equal(plan.options.maxTokens, 24);
  assert.equal(plan.lookup, false);
  assert.equal(plan.offerGuard, false);
  assert.equal(plan.reuse, false);
  assert.match(plan.prompt(view, [], "p.md").input, /previous\.md\nA short abstract\./);

  const fallback = planRequest({ ...cfg, markdownModel: "" }, "markdown");
  assert.equal(fallback.options.model, "coder");
  assert.equal(fallback.options.maxTokens, 24);
  assert.equal(planRequest(cfg, "go").options.maxTokens, 128);
  assert.equal(planRequest({ ...cfg, markdown: false }, "markdown"), undefined);
  assert.equal(planRequest({ ...cfg, model: "" }, "go"), undefined);
  assert.equal(planRequest(cfg, "unknown"), undefined);
});

test("per-language options follow the file, including guided requests, without affecting other routes", () => {
  const cfg = Object.freeze({
    ...config,
    additionalLanguages: true,
    languageModels: { markdown: "prose" },
    languageSettings: {
      go: { temperature: 0, debounceMs: 0, context: "compact", multiline: "singleLine" },
      markdown: { maxTokens: 48 },
      typescriptreact: { maxTokens: 64 },
    },
    temperature: 0.2,
    debounceMs: 80,
  });
  const go = planRequest(cfg, "go", undefined, { instruction: "Use the last entry" }).options;
  assert.equal(go.temperature, 0);
  assert.equal(go.debounceMs, 0);
  assert.equal(go.context, "compact");
  assert.equal(go.multiline, "singleLine");
  assert.equal(go.maxTokens, 128);
  const md = planRequest(cfg, "markdown").options;
  assert.equal(md.model, "prose");
  assert.equal(md.maxTokens, 48);
  assert.equal(md.temperature, 0.2);
  assert.equal(md.debounceMs, 80);
  assert.equal(planRequest(cfg, "typescriptreact").options.maxTokens, 64);
  assert.equal(planRequest(cfg, "typescript").options.maxTokens, 128);
  assert.equal(planRequest({ ...cfg, markdown: false }, "markdown"), undefined);
});

test("model selection uses the exact editor ID before sharing language rules", () => {
  const languageModels = {
    go: "q:go",
    markdown: "q:md",
    typescript: "ts",
    typescriptreact: "tsx",
    rust: "q:rs",
  };
  for (const apiMode of ["fim", "responses", "anthropic"]) {
    const cfg = Object.freeze({
      ...config,
      apiMode,
      additionalLanguages: true,
      genericLanguages: ["ruby"],
      languageModels,
    });
    for (const [language, model] of Object.entries({
      ...languageModels,
      ruby: "coder",
      java: "coder",
    })) {
      const plan = planRequest(cfg, language);
      assert.equal(plan.options.model, model);
      assert.equal(plan.options.maxTokens, language === "markdown" ? 24 : 128);
    }
    assert.equal(
      planRequest(cfg, "go", undefined, { instruction: "Use a guard" }).options.model,
      "q:go",
    );
    assert.equal(planRequest(cfg, "rust").rules, "rust");
    assert.equal(planRequest(cfg, "typescriptreact").rules, "typescript");
    assert.equal(planRequest({ ...cfg, code: false }, "go"), undefined);
    assert.equal(planRequest({ ...cfg, markdown: false }, "markdown"), undefined);
    assert.equal(planRequest({ ...cfg, additionalLanguages: false }, "rust"), undefined);
    assert.equal(planRequest({ ...cfg, model: "" }, "go").options.model, "q:go");
    assert.equal(planRequest({ ...cfg, model: "" }, "java"), undefined);
    assert.equal(
      planRequest({ ...cfg, languageModels: { typescript: "ts" } }, "typescriptreact").options
        .model,
      "coder",
    );
  }
});

test("cross-file policies stay independent through language overrides and one-time requests", () => {
  const cfg = {
    ...config,
    additionalLanguages: true,
    genericLanguages: ["ruby"],
    relatedContextBytes: 6144,
  };
  assert.equal(planRequest(cfg, "java").lookup, false);
  const enabled = {
    ...cfg,
    definitions: false,
    additionalDefinitions: true,
    languageSettings: {
      java: { prefixCharacters: 100, suffixCharacters: 80, lookupMs: 40, relatedContextBytes: 256 },
      python: { relatedContextBytes: 0 },
    },
  };
  for (const lang of ["go", "ruby", "markdown", "python"])
    assert.equal(planRequest(enabled, lang).lookup, false);
  for (const lang of ["java", "typescriptreact", "javascript", "rust"])
    assert.equal(planRequest(enabled, lang).lookup, true);
  assert.equal(planRequest(enabled, "java", "part").lookup, false);
  assert.equal(
    planRequest({ ...enabled, template: "custom", customTemplate: "{{prefix}}{{suffix}}" }, "java")
      .lookup,
    false,
  );
  const opts = planRequest(enabled, "java", undefined, undefined, "other").options;
  for (const [k, v] of Object.entries(enabled.languageSettings.java)) assert.equal(opts[k], v);
  assert.equal(planRequest(enabled, "typescript").options.relatedContextBytes, 6144);
  assert.equal(planRequest({ ...cfg, relatedContextBytes: 0 }, "go").lookup, false);
});

test("guided requests use the language comment syntax without modifying the editor gap", () => {
  const gap = { left: "    ", right: "end" };
  for (const lang of [
    "java",
    "javascript",
    "typescript",
    "javascriptreact",
    "typescriptreact",
    "python",
    "rust",
  ]) {
    const comment = lang === "python" ? "# " : "// ";
    for (const mode of ["qwen", "starcoder", "custom", "responses"]) {
      const cfg = {
        ...config,
        additionalLanguages: true,
        genericLanguages: [],
        template: mode,
        apiMode: mode === "responses" ? "responses" : "fim",
        customTemplate: "{{context}}{{prefix}}{{suffix}}",
      };
      const plan = planRequest(cfg, lang, undefined, {
        convention: "Keep names",
        instruction: "Sort",
      });
      const output = plan.prompt(gap, [{ name: "item", text: "type A" }], "demo");
      const prompt = typeof output === "string" ? output : output.input;
      assert.ok(prompt.includes(comment + "Keep names\n" + comment + "Sort\n"), lang + " " + mode);
      if (["starcoder", "custom"].includes(mode)) assert.ok(prompt.includes(comment + "type A\n"));
      assert.equal(plan.reuse, false);
      assert.equal(planRequest(cfg, lang).reuse, true);
    }
  }
  assert.deepEqual(gap, { left: "    ", right: "end" });
});

test("file goals are isolated from one-time model and instruction requests", () => {
  const gap = { left: "package main\n", right: "" };
  const goal = "Summarize the log";
  for (const apiMode of ["fim", "responses", "anthropic"]) {
    const ask = (guide, override) =>
      JSON.stringify(
        planRequest({ ...config, apiMode }, "go", undefined, guide, override, goal).prompt(
          gap,
          [],
          "main.go",
        ),
      );
    assert.ok(ask().includes(goal));
    assert.ok(!ask({ instruction: "Add a parser" }).includes(goal));
    assert.ok(!ask(undefined, "alternate").includes(goal));
  }
  assert.throws(
    () =>
      planRequest(config, "go", undefined, undefined, undefined, "<|fim_suffix|>").prompt(
        gap,
        [],
        "main.go",
      ),
    /Invalid guidance/,
  );
});
