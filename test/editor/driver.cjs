const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");

const limits = {
  ready: 120_000,
  dashboard: 90_000,
  passed: 240_000,
};

// Keep servicing input until the host finishes. A passive wait at the end
// can leave the extension host blocked on a picker only this driver can use.
function createDriver({
  has,
  host,
  scenario,
  now = performance.now.bind(performance),
  delay = sleep,
}) {
  return async function wait(marker, interact) {
    const timeout = limits[marker] ?? 30_000;
    const deadline = now() + timeout;
    while (!has(marker)) {
      const exit = host.signalCode ?? host.exitCode;
      if (exit != null)
        throw Error(`VS Code exited (${exit}) before ${marker} during ${scenario()}`);
      if (now() >= deadline) {
        throw Error(
          `Timed out after ${timeout / 1000}s waiting for ${marker} during ${scenario()}`,
        );
      }
      if (interact) await interact();
      await delay(100);
    }
  };
}

// The pass marker precedes normal workbench shutdown. Killing Electron at
// that point can leave its agent host holding the Windows profile log open.
async function stopEditor(host) {
  if (host.exitCode !== null || host.signalCode !== null) return;

  const terminate = setTimeout(() => host.kill(), 5000);
  const force = setTimeout(() => host.kill("SIGKILL"), 8000);
  try {
    await once(host, "exit");
  } finally {
    clearTimeout(terminate);
    clearTimeout(force);
  }
}

module.exports = { createDriver, stopEditor };
