const { test } = require("node:test");
const assert = require("node:assert/strict");
const { setTimeout: sleep } = require("node:timers/promises");
const { Session } = require("../out/session");
const gap = { scope: "file-v1", left: "return ", right: "\n}" };
const fresh = () => new AbortController();
test("typed-through reuse requires unchanged suffix, scope and prefix", async () => {
  const s = new Session();
  let count = 0;
  const call = (g) =>
    s.suggest(g, fresh().signal, async () => {
      count++;
      return "hello";
    });
  assert.equal(await call(gap), "hello");
  assert.equal(await call({ ...gap, left: "return h" }), "ello");
  assert.equal(count, 1);
  for (const edit of [{ right: "x" }, { scope: "changed" }, { left: "return z" }]) {
    await call({ ...gap, ...edit });
    await call(gap);
  }
  assert.equal(count, 7);
  s.clear();
});
test("compatible streams survive cancellation of their previous owner", async () => {
  const s = new Session(),
    first = fresh(),
    second = fresh();
  let release, network;
  const a = s.suggest(gap, first.signal, (signal, progress) => {
    network = signal;
    progress("hel");
    return new Promise((r) => {
      release = r;
    });
  });
  first.abort();
  const b = s.suggest({ ...gap, left: "return he" }, second.signal, () =>
    assert.fail("unexpected restart"),
  );
  assert.equal(await a, "");
  await sleep(25);
  assert.equal(network.aborted, false);
  release("hello");
  assert.equal(await b, "llo");
  s.clear();
});
test("an incompatible edit supersedes a pending result even without a cancellation notification", async () => {
  const s = new Session();
  let release;
  const a = s.suggest(
    gap,
    fresh().signal,
    () =>
      new Promise((r) => {
        release = r;
      }),
  );
  const b = s.suggest({ ...gap, left: "x" }, fresh().signal, async () => "new");
  release("old");
  assert.equal(await b, "new");
  assert.equal(await a, "");
  s.clear();
});
test("cancelling during setup prevents dispatch when a delayed key becomes available", async () => {
  const session = new Session();
  const caller = fresh();
  const key = Promise.withResolvers();
  let sent = false;
  const result = session.suggest(gap, caller.signal, async (signal, _progress, markDispatched) => {
    await key.promise;
    signal.throwIfAborted();
    markDispatched();
    sent = true;
    return "late";
  });
  caller.abort();
  key.resolve();
  assert.equal(await result, "");
  assert.equal(sent, false);
  assert.equal(session.available, false);
});

test("a dispatched request can be reclaimed before its first delta", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const session = new Session();
  const caller = fresh();
  const worker = Promise.withResolvers();
  const first = session.suggest(gap, caller.signal, (_signal, _progress, markDispatched) => {
    markDispatched();
    return worker.promise;
  });
  caller.abort();
  assert.equal(await first, "");
  t.mock.timers.tick(5);
  const second = session.suggest(gap, fresh().signal, () => assert.fail("unexpected restart"));
  t.mock.timers.tick(20);
  worker.resolve("result");
  assert.equal(await second, "result");
  session.clear();
});

test("orphaned requests abort and cancelled callbacks settle immediately", async () => {
  const s = new Session(),
    token = fresh();
  let network;
  const result = s.suggest(gap, token.signal, (signal, _progress, markDispatched) => {
    markDispatched();
    network = signal;
    return new Promise(() => {});
  });
  token.abort();
  assert.equal(await result, "");
  await sleep(24);
  assert.equal(network.aborted, true);
});
test("a failed worker is evicted and its error reaches the owner", async () => {
  const s = new Session();
  await assert.rejects(
    s.suggest(gap, fresh().signal, async () => {
      throw new Error("offline");
    }),
    /offline/,
  );
  assert.equal(await s.suggest(gap, fresh().signal, async () => "recovered"), "recovered");
  s.clear();
});

test("only four recent positions survive, and hits refresh their order", async () => {
  const s = new Session();
  let count = 0;
  const ask = (left, historyVersion = 2) =>
    s.suggest({ ...gap, left, historyVersion }, fresh().signal, async () => String(++count));
  for (const letter of "abcd") {
    await ask(letter);
    s.move();
  }
  assert.equal(await ask("a"), "1");
  assert.equal(await ask("e"), "5");
  assert.equal(await ask("b"), "6");
  assert.equal(await ask("a"), "1");
  s.move();
  assert.equal(await ask("a", 3), "7");
  s.clear();
  assert.equal(s.available, false);
  assert.equal(await ask("a"), "8");
  s.clear();
});

test("history expires from generation and never matches a partial edit or changed suffix", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = new Session();
  let calls = 0;
  const ask = (patch = {}, reuse = true) =>
    s.suggest(
      { ...gap, historyVersion: 0, ...patch },
      fresh().signal,
      async () => {
        calls++;
        return "hello";
      },
      undefined,
      reuse,
    );
  await ask();
  s.move();
  assert.equal(s.matches({ ...gap, historyVersion: 0, left: "return h" }), false);
  assert.equal(s.matches({ ...gap, historyVersion: 0, right: "changed" }), false);
  t.mock.timers.tick(14000);
  await ask();
  assert.equal(calls, 1);
  s.move();
  t.mock.timers.tick(1000);
  assert.equal(s.available, false);
  await ask();
  s.move();
  await ask({}, false);
  assert.equal(s.available, false);
  assert.equal(calls, 3);
});

test("movement cancels an unfinished job without discarding previous positions", async () => {
  const s = new Session();
  const origin = { ...gap, historyVersion: 1 };
  await s.suggest(origin, fresh().signal, async () => "one");
  let release, network;
  const pending = s.suggest({ ...origin, left: "other" }, fresh().signal, (signal) => {
    network = signal;
    return new Promise((r) => {
      release = r;
    });
  });
  s.move();
  assert.ok(network.aborted);
  release("stale");
  assert.equal(await pending, "");
  assert.equal(await s.suggest(origin, fresh().signal, async () => "wrong"), "one");
  s.clear();
});

test("movement, reset and replacement release the caller even when the worker ignores abort", async () => {
  for (const action of ["move", "clear", "replace"]) {
    const session = new Session();
    const worker = Promise.withResolvers();
    const pending = session.suggest(gap, fresh().signal, () => worker.promise);

    if (action === "replace") {
      const other = { ...gap, left: "other" };
      assert.equal(await session.suggest(other, fresh().signal, async () => "new"), "new");
    } else {
      session[action]();
    }

    const nextTurn = new Promise((resolve) => setImmediate(() => resolve("still waiting")));
    assert.equal(await Promise.race([pending, nextTurn]), "", action);
    worker.resolve("stale");
    session.clear();
  }
});

test("an ordinary request cannot reuse an in-flight guided completion at the same cursor", async () => {
  const s = new Session();
  const origin = { ...gap, historyVersion: 0 };
  let release;
  const guided = s.suggest(
    origin,
    fresh().signal,
    (_signal, progress) => {
      progress("guided");
      return new Promise((resolve) => {
        release = resolve;
      });
    },
    undefined,
    false,
  );
  const ordinary = s.suggest(origin, fresh().signal, async () => "ordinary");
  release("guided");
  assert.equal(await ordinary, "ordinary");
  assert.equal(await guided, "");
  s.clear();
});
