const test = require("node:test");
const assert = require("node:assert/strict");
const { Economy } = require("../out/economy");
const { Session } = require("../out/session");

test("adaptive timing accounts for time that VS Code already waited", () => {
  const policy = new Economy();
  policy.changed(1, [{ text: "v", rangeLength: 0 }], 100);
  assert.equal(policy.schedule("off", 1, 0, 100), 0);
  assert.equal(policy.schedule("moderate", 1, 0, 175), 50);
  policy.changed(2, [{ text: "a", rangeLength: 0 }], 220);
  assert.equal(policy.schedule("moderate", 2, 0, 295), 120);
  assert.equal(policy.schedule("aggressive", 2, 0, 295), 200);
  assert.equal(policy.schedule("moderate", 2, 0, 450), 0);
  policy.changed(3, [{ text: " ", rangeLength: 0 }], 330);
  assert.equal(policy.schedule("moderate", 3, 0, 406), 0);
  policy.changed(4, [{ text: "", rangeLength: 1 }], 500);
  assert.equal(policy.schedule("moderate", 4, 0, 575), 175);
  assert.equal(policy.schedule("moderate", 5, 0, 575), 0);
});

test("bulk changes and blank runs have narrower rules than normal edits", () => {
  const policy = new Economy();
  policy.changed(1, [{ text: "a".repeat(65), rangeLength: 0 }], 0);
  assert.equal(policy.schedule("aggressive", 1, 0, 80), "Bulk edit or blank lines");
  assert.equal(policy.schedule("moderate", 1, 0, 80), 170);
  policy.changed(2, [{ text: "\n\t", rangeLength: 0 }], 120);
  assert.equal(policy.blankRun("aggressive", 2, "func main(){\n\t"), false);
  assert.equal(policy.blankRun("aggressive", 2, "x\r\n \r\n\t"), true);
  assert.equal(policy.blankRun("moderate", 2, "x\r\n \r\n\t"), false);
  policy.moved(2);
  assert.equal(policy.schedule("moderate", 2, 1, 200), "Cursor moved");
  policy.changed(3, [{ text: "x", rangeLength: 0 }], 250);
  assert.equal(typeof policy.schedule("moderate", 3, 1, 300), "number");
});

test("cooldowns are scoped to the same location, expire and can be cleared immediately", () => {
  const policy = new Economy();
  const pos = { line: 0, character: 4 };
  policy.dismiss(3, pos, 0);
  assert.equal(policy.blocked(3, pos, 4, false, 1999), "Dismissal cooldown");
  assert.equal(policy.blocked(3, pos, 4, true, 2000), undefined);
  assert.equal(policy.blocked(4, pos, 4, true, 1), undefined);
  policy.changed(4, [{ text: "x", rangeLength: 0 }], 100);
  assert.equal(policy.schedule("moderate", 4, 0, 150), 250);
  policy.rememberEmpty(4, 5, 500);
  assert.equal(policy.blocked(4, pos, 5, false, 501), undefined);
  assert.equal(policy.blocked(4, pos, 4, true, 501), undefined);
  assert.equal(policy.blocked(4, pos, 5, true, 5499), "Recent empty result");
  assert.equal(policy.blocked(4, pos, 5, true, 5500), undefined);
  policy.retry();
  assert.equal(policy.blocked(4, pos, 5, true, 501), undefined);
});

for (const [mode, count, lifetime] of [
  ["off", 8, 30_000],
  ["moderate", 32, 120_000],
  ["aggressive", 64, 120_000],
]) {
  test(mode + " uses bounded exact history and revisits do not renew expiry", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const s = new Session(() => mode);
    const gap = (i) => ({ left: String(i), right: "suffix", scope: "doc", historyVersion: 0 });
    const signal = new AbortController().signal;
    for (let i = 0; i <= count; i++) {
      await s.suggest(gap(i), signal, async () => "value");
      s.move();
    }
    assert.equal(s.matches(gap(0)), false);
    for (let i = 1; i <= count; i++) assert.equal(s.matches(gap(i)), true);
    assert.equal(s.matches({ ...gap(1), right: "changed" }), false);
    assert.equal(s.matches({ ...gap(1), scope: "other" }), false);
    t.mock.timers.tick(lifetime - 1);
    assert.equal(
      await s.suggest(gap(1), signal, async () => assert.fail("should be cached")),
      "value",
    );
    t.mock.timers.tick(1);
    assert.equal(s.available, false);
  });
}

test("a first member letter after a typed dot gets priority only at the adjacent position", () => {
  for (const [offset, delay] of [
    [11, 0],
    [13, 115],
  ]) {
    const policy = new Economy();
    policy.changed(1, [{ text: ".", rangeLength: 0, rangeOffset: 10 }], 0);
    policy.changed(2, [{ text: "N", rangeLength: 0, rangeOffset: offset }], 130);
    assert.equal(policy.schedule("moderate", 2, 0, 210), delay);
  }
});
