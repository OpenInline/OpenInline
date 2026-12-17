const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createDriver, stopEditor } = require("./editor/driver.cjs");

function fixture() {
  const markers = new Set();
  const host = { exitCode: null, signalCode: null };
  let elapsed = 0;
  const now = () => elapsed;
  const wait = createDriver({
    host,
    has: (name) => markers.has(name),
    scenario: () => "anotherModel",
    now,
    delay: async (ms) => {
      elapsed += ms;
    },
  });
  return { markers, host, now, wait };
}

test("the driver still answers a late picker after slow startup and a slow editor suite", async () => {
  const { wait, markers, now } = fixture();
  await wait("ready", () => {
    if (now() >= 45_000) markers.add("ready");
  });
  const started = now();
  await wait("passed", () => {
    if (now() - started >= 56_000) markers.add("passed");
  });
  assert.ok(markers.has("passed"));
});

test("a missing marker names the scenario, while exits and failed interactions fail immediately", async () => {
  const { wait, host, now } = fixture();
  await assert.rejects(wait("passed"), /240s waiting for passed during anotherModel/);
  const elapsed = now();
  await assert.rejects(
    wait("passed", async () => {
      throw Error("picker did not open");
    }),
    /picker did not open/,
  );
  host.exitCode = 0;
  await assert.rejects(wait("ready"), /exited .* before ready/);
  host.exitCode = null;
  host.signalCode = "SIGTERM";
  await assert.rejects(wait("tab"), /SIGTERM/);
  assert.equal(now(), elapsed);
});

test("normal editor shutdown leaves child processes time to close profile files", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const host = Object.assign(new EventEmitter(), fixture().host, { kill: t.mock.fn() });
  const stopped = stopEditor(host);
  t.mock.timers.tick(1500);
  host.exitCode = 0;
  host.emit("exit", 0);
  await stopped;
  await stopEditor(host);
  t.mock.timers.tick(10000);
  assert.equal(host.kill.mock.callCount(), 0);
});

test("stalled editor shutdown still escalates and waits for exit", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const signals = [];
  const host = Object.assign(new EventEmitter(), fixture().host, {
    kill: (signal = "SIGTERM") => signals.push(signal),
  });
  const stopped = stopEditor(host);
  t.mock.timers.tick(5000);
  assert.deepEqual(signals, ["SIGTERM"]);
  t.mock.timers.tick(3000);
  assert.deepEqual(signals, ["SIGTERM", "SIGKILL"]);
  assert.equal(host.listenerCount("exit"), 1);
  host.emit("exit", null, "SIGKILL");
  await stopped;
});
