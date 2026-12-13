const { test } = require("node:test");
const assert = require("node:assert/strict");
const { host } = require("./host.cjs");

const day = 24 * 60 * 60 * 1000;
function profile(storage = new Map()) {
  const h = host(storage);
  h.register();
  h.global.markdownModel = " old-writer ";
  h.global.languageModels = { go: " go-model ", rust: "other" };
  h.workspace.languageModels = { python: "workspace-only" };
  const offer = () => h.migrations.offerMigration(h.ctx.globalState);
  const run = () => h.invoke("migrateDeprecatedSettings");
  return { ...h, offer, run };
}

test("only explicit legacy User Settings qualify for migration", async () => {
  const h = profile();
  delete h.global.markdownModel;
  h.workspace.markdownModel = "workspace-only";
  await h.offer();
  assert.deepEqual(h.messages, []);
  assert.equal(h.migrations.migrationHint(), undefined);
  await h.run();
  assert.match(h.messages.pop(), /no deprecated/i);
  assert.deepEqual(h.global.languageModels, { go: " go-model ", rust: "other" });
});

test("migration never copies a malformed model ID or overwrites an invalid map", async () => {
  for (const values of [
    { markdownModel: "invalid\nid" },
    { languageModels: { go: "invalid\tid" } },
  ]) {
    const h = profile();
    Object.assign(h.global, values);
    const original = structuredClone(h.global);
    await h.offer();
    assert.deepEqual(h.messages, []);
    await h.run();
    assert.deepEqual(h.global, original);
    assert.match(h.messages.pop(), /Check openInline/);
  }
});

test("the prompt migrates only after approval and preserves other user entries", async () => {
  const h = profile();
  const answer = Promise.withResolvers();
  h.vs.window.showInformationMessage = (text, ...buttons) => {
    assert.match(text, /legacy openInline.markdownModel/);
    assert.doesNotMatch(text, /old-writer/);
    assert.deepEqual(buttons, ["Migrate Settings", "Remind Me Later", "Don't Show Again"]);
    return answer.promise;
  };
  const prompt = h.offer();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(h.global.languageModels.markdown, undefined);
  assert.ok(h.global.markdownModel);
  answer.resolve("Migrate Settings");
  await prompt;
  assert.deepEqual(h.global, {
    languageModels: { go: " go-model ", rust: "other", markdown: "old-writer" },
  });
  assert.equal(h.migrations.migrationHint(), undefined);
  assert.match(h.messages.pop(), /migrated/);
});

test("closing and postponing use 7 days then 30 across launches, and dismissal only hides this prompt", async (t) => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const storage = new Map([["unrelated", "untouched"]]);
  const shown = [];
  async function launch(action) {
    const h = profile(storage);
    h.vs.window.showInformationMessage = () => {
      shown.push(now);
      return action;
    };
    await h.offer();
    assert.equal(h.global.markdownModel, " old-writer ");
    return h;
  }
  await launch();
  now += 7 * day - 1;
  await launch();
  assert.equal(shown.length, 1);
  now++;
  await launch("Remind Me Later");
  now += 30 * day - 1;
  await launch();
  assert.equal(shown.length, 2);
  now++;
  await launch("Don't Show Again");
  now += 365 * day;
  const h = await launch();
  assert.equal(shown.length, 3);
  assert.equal(storage.get("unrelated"), "untouched");
  assert.doesNotMatch(JSON.stringify([...storage]), /old-writer|go-model/);
  assert.match(h.migrations.migrationHint(), /Migrate Deprecated Settings/);
  await h.run();
  assert.equal(h.global.languageModels.markdown, "old-writer");
  assert.equal(h.global.markdownModel, undefined);
});

test("matching and empty selections remove only the redundant key and can run twice", async () => {
  for (const old of ["old-writer", "  ", ""]) {
    const h = profile();
    h.global.markdownModel = old;
    const models = { ...h.global.languageModels, markdown: " old-writer " };
    h.global.languageModels = models;
    await h.run();
    await h.run();
    assert.equal(h.global.languageModels, models);
    assert.equal(h.global.markdownModel, undefined);
  }
});

test("conflicts and invalid settings preserve both values and never print them", async () => {
  for (const settings of [
    { languageModels: { markdown: "private-writer" } },
    { languageModels: { go: 42 } },
    { languageModels: null },
    { markdownModel: false },
  ]) {
    const h = profile();
    Object.assign(h.global, settings);
    const original = structuredClone(h.global);
    await h.offer();
    assert.deepEqual(h.messages, []);
    await h.run();
    assert.deepEqual(h.global, original);
    assert.match(h.messages[0], /User Settings/);
    assert.doesNotMatch(h.messages[0], /private-|old-writer/);
  }
});

test("failed, unverified or concurrent writes keep the original available for review or retry", async () => {
  for (const fault of ["copy", "remove", "lost", "changed", "map"]) {
    const h = profile();
    const config = h.vs.workspace.getConfiguration("openInline");
    const save = config.update;
    h.vs.workspace.getConfiguration = () => config;
    config.update = async (key, value, target) => {
      if (key === "languageModels") {
        if (fault === "copy") throw Error("private-error");
        if (fault === "lost") return;
        if (fault === "changed") h.global.markdownModel = "newer-choice";
        if (fault === "map") delete value.go;
      } else if (fault === "remove") throw Error("private-error");
      await save(key, value, target);
    };
    await h.run();
    assert.equal(
      h.global.markdownModel,
      fault === "changed" ? "newer-choice" : " old-writer ",
      fault,
    );
    assert.match(h.messages[0], /finish migrating/);
    assert.doesNotMatch(h.messages[0], /private-|old-writer/);
    if (fault === "remove") {
      config.update = save;
      await h.run();
      assert.equal(h.global.languageModels.markdown, "old-writer");
      assert.equal(h.global.markdownModel, undefined);
    }
  }
});

test("a delayed response to the prompt cannot migrate a newer selection", async () => {
  const h = profile();
  h.vs.window.showInformationMessage = async () => {
    h.global.markdownModel = "edited";
    return "Migrate Settings";
  };
  await h.offer();
  assert.equal(h.global.markdownModel, "edited");
  assert.equal(h.global.languageModels.markdown, undefined);
});
