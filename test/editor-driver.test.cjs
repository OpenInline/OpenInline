const test = require("node:test");
const assert = require("node:assert/strict");
const { createDriver } = require("./editor/driver.cjs");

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
