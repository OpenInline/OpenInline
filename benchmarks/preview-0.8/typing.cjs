// Synthetic virtual time. An exact answer and a correction have the same
// network schedule. No live workbench, network socket or model is required.
const { setImmediate: drain } = require("node:timers/promises");
const assert = require("node:assert/strict");
const { Session } = require("../../out/session");

async function replay(clock, { handoff, pace, lag, kind, adaptiveDelay = false }) {
  const s = new Session();
  let active,
    starts = 0,
    elapsed;
  const tasks = [];
  const prefixes =
    kind === "pause"
      ? ["", "a"]
      : kind === "backspace"
        ? ["", "a", "ab", "a"]
        : ["", "a", "ab", "abc"];
  const first = pace + lag;
  let previous;
  let rapidEdits = 0;
  async function call(i, signal) {
    const now = Date.now();
    const interval = now - previous;
    previous = now;
    rapidEdits = interval < 100 ? rapidEdits + 1 : 0;
    const typed = prefixes[i];
    const gap = { scope: "file", left: "return " + typed, right: "\n}" };
    if (handoff && !s.matches(gap)) {
      const wait = s.waitForPrefix(gap, signal, Date.now());
      if (wait) await wait;
    }
    if (!s.matches(gap)) {
      s.move();
      if (adaptiveDelay && rapidEdits >= 2) {
        await new Promise((resolve) => setTimeout(resolve, interval + 8));
        if (signal.aborted) return "";
      }
    }
    return s.suggest(gap, signal, (cancel, progress, dispatch) => {
      dispatch();
      starts++;
      const answer =
        (kind === "mismatch" || kind === "pause") && i < prefixes.length - 1
          ? "wrong"
          : "abcdef".slice(typed.length);
      return new Promise((resolve) => {
        const begin = setTimeout(() => progress(answer.slice(0, 3)), first);
        const end = setTimeout(() => resolve(answer), first + 65);
        cancel.addEventListener(
          "abort",
          () => {
            clearTimeout(begin);
            clearTimeout(end);
            resolve("");
          },
          { once: true },
        );
      });
    });
  }

  for (let i = 0; i < prefixes.length; i++) {
    active?.abort();
    active = new AbortController();
    const { signal } = active;
    const start = Date.now();
    tasks.push(
      call(i, signal).then((text) => {
        if (signal.aborted) assert.equal(text, "");
        if (i === prefixes.length - 1) {
          assert.equal(text, "abcdef".slice(prefixes[i].length));
          elapsed = Date.now() - start;
        }
      }),
    );
    await drain();
    const duration = i === prefixes.length - 1 ? first + 200 : pace;
    for (let t = 0; t < duration; t++) {
      clock.tick(1);
      await drain();
    }
  }
  await Promise.all(tasks);
  s.clear();
  return { starts, elapsed };
}

if (require.main === module) {
  const { mock } = require("node:test");
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  (async () => {
    console.log(
      "kind,pace,lag,baselineRequests,trialRequests,baselineMs,trialMs,debounceRequests,debounceMs",
    );
    for (const kind of ["match", "mismatch", "backspace", "pause"]) {
      for (const pace of [40, 80, 120]) {
        for (const lag of [-10, 3, 6, 10, 15, 30, 50]) {
          const opts = { pace, lag, kind };
          const a = await replay(mock.timers, opts);
          const b = await replay(mock.timers, { ...opts, handoff: true });
          const c = await replay(mock.timers, { ...opts, adaptiveDelay: true });
          console.log(
            [kind, pace, lag, a.starts, b.starts, a.elapsed, b.elapsed, c.starts, c.elapsed].join(
              ",",
            ),
          );
        }
      }
    }
  })().finally(() => mock.timers.reset());
}
module.exports = { replay };
