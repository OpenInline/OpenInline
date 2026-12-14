const { test } = require("node:test");
const assert = require("node:assert/strict");
const { host } = require("./host.cjs");

// Activation gets a fresh extension host but shares a profile's state and User Settings.
function profile(initial = {}, storage = new Map()) {
  const messages = [];
  const links = [];
  let prefs = { ...initial };
  return {
    messages,
    links,
    storage,
    async launch(version, answer, changes = {}) {
      const h = host(storage);
      Object.assign(h.global, prefs, changes);
      h.vs.env = { openExternal: async (uri) => links.push(uri.href) };
      h.vs.window.showInformationMessage = async (text, ...actions) => {
        messages.push({ text, actions });
        return answer;
      };
      await h.notifications.showStartupNotice(h.ctx.globalState, version, h.settings.settings());
      prefs = h.global;
      return h;
    },
  };
}

test("a fresh install offers setup only, including on a patch with autocomplete off", async () => {
  const p = profile({ enabled: false });
  const first = await p.launch("0.9.1", "Guided Setup");
  assert.deepEqual(first.calls, [["openInline.guidedSetup"]]);
  assert.deepEqual(first.global, { enabled: false });
  await p.launch("0.9.1");
  await p.launch("0.9.2");
  assert.equal(p.messages.length, 1);
  assert.match(p.messages[0].text, /Guided Setup/);
  assert.deepEqual(p.links, []);
});

test("0.9.0 invitation markers survive the patch and stay separate from minor release notices", async () => {
  for (const marker of ["offered", "dismissed"]) {
    const p = profile({ enabled: false }, new Map([["guidedSetup.invitation", marker]]));
    await p.launch("0.9.1");
    assert.deepEqual(p.messages, []);
    await p.launch("0.10.0", "View Changelog");
    await p.launch("0.10.0");
    await p.launch("0.10.2");
    await p.launch("0.9.1");
    await p.launch("0.10.3");
    assert.equal(p.messages.length, 1);
    assert.match(p.messages[0].text, /What’s new.*0\.10\.0/);
    assert.deepEqual(p.messages[0].actions, ["View Changelog", "Don't Show Again"]);
    assert.deepEqual(p.links, ["https://docs.openinline.dev/CHANGELOG/"]);
    assert.equal(p.storage.get("guidedSetup.invitation"), marker);
  }
});

test("skipping releases shows only the current minor, and closing the notice is not permanent", async () => {
  const p = profile();
  await p.launch("0.9.1");
  await p.launch("0.12.2");
  await p.launch("0.12.3");
  await p.launch("0.13.0");
  assert.equal(p.messages.length, 3);
  assert.match(p.messages[1].text, /0\.12\.2/);
  assert.match(p.messages[2].text, /0\.13\.0/);
  assert.deepEqual(p.links, []);
});

test("permanent dismissal changes only Show What's New and does not replay skipped versions", async () => {
  const p = profile({ enabled: false, model: "private-model" });
  await p.launch("0.9.1");
  const result = await p.launch("0.10.0", "Don't Show Again");
  assert.deepEqual(result.global, { enabled: false, model: "private-model", showWhatsNew: false });
  await p.launch("0.11.0");
  await p.launch("0.11.1", undefined, { showWhatsNew: true });
  assert.equal(p.messages.length, 2);
  await p.launch("0.12.0");
  assert.equal(p.messages.length, 3);
  assert.match(p.messages[2].text, /0\.12\.0/);
  assert.doesNotMatch(JSON.stringify([...p.storage]), /private-model/);
  assert.deepEqual(p.links, []);
});

test("only due migrations take priority and notices never stack on one launch", async () => {
  const p = profile({ markdownModel: "old", enabled: false });
  await p.launch("0.9.1", "Remind Me Later");
  assert.equal(p.messages.length, 1);
  assert.match(p.messages[0].text, /legacy/);
  await p.launch("0.9.1");
  assert.equal(p.messages.length, 2);
  assert.match(p.messages[1].text, /Guided Setup/);
  p.storage.set("migration.markdownModel.v1", 1);
  await p.launch("0.10.0", "Don't Show Again");
  assert.equal(p.messages.length, 3);
  assert.match(p.messages[2].text, /legacy/);
  await p.launch("0.10.1");
  assert.equal(p.messages.length, 3);
  await p.launch("0.11.0");
  assert.match(p.messages[3].text, /What’s new/);
});

test("invalid preferences and unavailable profile storage do not break activation", async () => {
  const h = host();
  await h.notifications.showStartupNotice(h.ctx.globalState, "0.9.1", undefined);
  h.ctx.globalState.update = async () => {
    throw Error("private failure");
  };
  await h.notifications.showStartupNotice(h.ctx.globalState, "0.10.0", h.settings.settings());
  assert.deepEqual(h.messages, []);
  assert.deepEqual(h.calls, []);
});

test("opting out of release news never suppresses setup or migration reminders", async () => {
  const p = profile({ showWhatsNew: false });
  await p.launch("0.9.1");
  await p.launch("0.10.0");
  await p.launch("0.11.0", undefined, { markdownModel: "old" });
  assert.equal(p.messages.length, 2);
  assert.match(p.messages[0].text, /Guided Setup/);
  assert.match(p.messages[1].text, /legacy/);
  assert.deepEqual(p.links, []);
});

test("failed permanent dismissal explains how to disable release notices manually", async () => {
  const h = host();
  const cfg = h.settings.settings();
  await h.notifications.showStartupNotice(h.ctx.globalState, "0.9.1", cfg);
  const config = h.vs.workspace.getConfiguration("openInline");
  config.update = async () => {
    throw Error("private failure");
  };
  h.vs.workspace.getConfiguration = () => config;
  h.vs.window.showInformationMessage = async () => "Don't Show Again";
  await h.notifications.showStartupNotice(h.ctx.globalState, "0.10.0", cfg);
  assert.match(h.messages.at(-1), /openInline.showWhatsNew/);
  assert.doesNotMatch(h.messages.at(-1), /private failure/);
});
