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

test("the default cache evicts the least recently used position on the ninth insertion", async () => {
  const s = new Session();
  let count = 0;
  const ask = (left, historyVersion = 2) =>
    s.suggest({ ...gap, left, historyVersion }, fresh().signal, async () => String(++count));
  for (const letter of "abcdefgh") {
    await ask(letter);
    s.move();
  }
  assert.equal(await ask("a"), "1");
  assert.equal(await ask("i"), "9");
  assert.equal(await ask("b"), "10");
  assert.equal(await ask("a"), "1");
  s.move();
  assert.equal(await ask("a", 3), "11");
  s.clear();
  assert.equal(s.available, false);
  assert.equal(await ask("a"), "12");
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
  t.mock.timers.tick(29_000);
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

test("cross-editor history requires the same version, caret and both sides and never extends expiry", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = new Session();
  const a = { ...gap, historyVersion: 4, revisitKey: "a-v4-at-7" };
  await s.suggest(a, fresh().signal, async () => "cached");
  t.mock.timers.tick(29_000);
  s.switchEditor();
  for (const patch of [
    { revisitKey: "a-v5-at-7" },
    { revisitKey: "b-v4-at-7" },
    { revisitKey: undefined },
    { left: "return c" },
    { right: "different" },
  ]) {
    assert.equal(s.matches({ ...a, ...patch }), false);
  }
  const back = { ...a, scope: "new-generation" };
  assert.equal(
    await s.suggest(back, fresh().signal, () => assert.fail("unnecessary restart")),
    "cached",
  );
  assert.equal(
    await s.suggest({ ...back, left: "return c" }, fresh().signal, () => assert.fail()),
    "ached",
  );
  s.switchEditor();
  t.mock.timers.tick(1000);
  assert.equal(s.available, false);
});

test("editor switches abort unfinished work and discard non-transferable results", async () => {
  const s = new Session();
  await s.suggest(
    { ...gap, historyVersion: 1 },
    fresh().signal,
    async () => "depends on another file",
  );
  s.move();
  const pending = s.suggest({ ...gap, left: "other" }, fresh().signal, () => new Promise(() => {}));
  s.switchEditor();
  assert.equal(await pending, "");
  assert.equal(s.available, false);
});

test("brief handoff waits only for a dispatched matching edit and releases on cancel, expiry or movement", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const next = { ...gap, left: gap.left + "c" };
  for (const action of ["hit", "miss", "move", "cancel", "expire", "clear", "settle", "error"]) {
    const s = new Session(),
      first = fresh(),
      second = fresh();
    const worker = Promise.withResolvers();
    let step;
    const original = s.suggest(gap, first.signal, (_signal, progress, dispatch) => {
      step = progress;
      dispatch();
      return worker.promise;
    });
    assert.equal(s.waitForPrefix(next, second.signal), undefined);
    first.abort();
    assert.equal(await original, "");
    for (const patch of [
      { scope: "wrong" },
      { right: "wrong" },
      { left: "another" },
      { left: "return ca" },
    ]) {
      assert.equal(s.waitForPrefix({ ...next, ...patch }, second.signal), undefined);
    }
    const wait = s.waitForPrefix(next, second.signal);
    assert.ok(wait);
    if (action === "move") s.move();
    if (action === "clear") s.clear();
    if (action === "cancel") second.abort();
    if (action === "hit") step("ca");
    if (action === "miss") step("b");
    if (action === "expire") t.mock.timers.tick(8);
    if (action === "settle") worker.resolve("cat");
    if (action === "error") worker.reject(new Error("offline"));
    await wait;
    assert.equal(s.matches(next), action === "hit" || action === "settle", action);
    if (action === "hit") {
      const reused = s.suggest(next, second.signal, () => assert.fail("unexpected dispatch"));
      worker.resolve("cat");
      assert.equal(await reused, "at");
    }
    if (action === "expire" || action === "cancel") {
      assert.equal(s.waitForPrefix(next, fresh().signal), undefined);
      t.mock.timers.tick(12);
      assert.equal(s.available, false);
    }
    s.clear();
    worker.resolve("");
  }
});

test("resume keeps only the most recently offered remainder within the original lifetime", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const whole of [true, false]) {
    const session = new Session();
    const original = { ...gap, historyVersion: whole ? 0 : 5, revisitKey: "before" };
    const part = {
      ...original,
      left: "return he",
      historyVersion: whole ? 0 : 6,
      revisitKey: "part",
    };
    const noRequest = () => assert.fail("unexpected request");
    const ask = (view) => session.suggest(view, fresh().signal, noRequest);
    await session.suggest(original, fresh().signal, async () => "hello");
    assert.equal(await ask(part), "llo");
    session.offered(part, part.left.length);
    session.offered({ ...part, right: "stale" }, 999);
    session.move();
    assert.equal(session.resumePrefixLength(999, 6), undefined);
    assert.equal(session.resumePrefixLength(part.left.length, 6), part.left.length);
    assert.equal(session.matches({ ...part, scope: "elsewhere" }), false);
    assert.equal(session.matches({ ...part, right: "changed" }), false);
    assert.equal(session.matches({ ...part, left: "return hel" }), false);
    assert.equal(session.matches({ ...part, left: "return ha" }), false);
    assert.equal(session.matches({ ...part, historyVersion: 8 }), false);
    assert.equal(await ask(part), "llo");
    const later = { ...part, left: "return hel", historyVersion: whole ? 0 : 7 };
    assert.equal(await ask(later), "lo");
    session.offered(later, later.left.length);
    session.move();
    assert.equal(session.matches(part), false);
    t.mock.timers.tick(29_999);
    assert.equal(await ask(later), "lo");
    t.mock.timers.tick(1);
    assert.equal(session.matches(later), false);
    session.clear();
  }
});

test("a partial position cannot cross tabs or attach to a stale stream", async () => {
  const session = new Session();
  const original = { ...gap, historyVersion: 0, revisitKey: "before" };
  const part = { ...original, left: gap.left + "he", revisitKey: "after" };
  await session.suggest(original, fresh().signal, async () => "hello");
  await session.suggest(part, fresh().signal, () => assert.fail());
  session.offered(part, part.left.length);
  session.switchEditor();
  assert.equal(session.resumePrefixLength(part.left.length, 1), undefined);
  assert.equal(session.matches(part), false);
  assert.ok(session.matches(original));
  await session.suggest(original, fresh().signal, () => assert.fail());
  session.move();
  assert.equal(session.matches(part), false);
  session.clear();
});

test("deleting a dispatched typo can restore a whole-file offer but not a changed window", async () => {
  for (const whole of [true, false]) {
    const session = new Session();
    const snapshot = (text, version) => ({
      ...gap,
      left: gap.left + text,
      historyVersion: whole ? 0 : version,
    });
    const part = snapshot("he", 2);
    await session.suggest(snapshot("", 1), fresh().signal, async () => "hello");
    assert.equal(await session.suggest(part, fresh().signal, () => assert.fail()), "llo");
    session.offered(part, part.left.length);

    const typo = fresh();
    const worker = Promise.withResolvers();
    const pending = session.suggest(snapshot("hex", 3), typo.signal, (_, _progress, dispatch) => {
      dispatch();
      return worker.promise;
    });
    typo.abort();
    assert.equal(await pending, "");
    const kinds = [];
    const back = await session.suggest(
      snapshot("he", 4),
      fresh().signal,
      async () => "recomputed",
      (kind) => kinds.push(kind),
    );
    assert.equal(back, whole ? "llo" : "recomputed");
    assert.deepEqual(kinds, [whole ? "cache" : "fresh"]);
    worker.resolve("late answer");
    session.clear();
  }
});

test("a stream handoff can resume locally while only the original offer can cross tabs", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const session = new Session();
  const original = { ...gap, historyVersion: 0, revisitKey: "a-v1" };
  const partial = { ...original, left: gap.left + "h", revisitKey: "a-v2" };
  const secondFile = { ...original, scope: "other", revisitKey: "b-v1" };
  const worker = Promise.withResolvers();
  const first = fresh();
  let deliver;
  const pending = session.suggest(original, first.signal, (_, progress, dispatch) => {
    deliver = progress;
    dispatch();
    return worker.promise;
  });
  first.abort();
  assert.equal(await pending, "");

  const next = fresh();
  const wait = session.waitForPrefix(partial, next.signal);
  assert.ok(wait);
  deliver("hel");
  await wait;
  const paths = [];
  const reuse = (view) =>
    session.suggest(
      view,
      next.signal,
      () => assert.fail("unexpected dispatch"),
      (path) => paths.push(path),
    );
  const handoff = reuse(partial);
  worker.resolve("hello");
  assert.equal(await handoff, "ello");
  session.offered(partial, partial.left.length);
  session.move();
  assert.equal(await reuse(partial), "ello");
  session.switchEditor();

  const late = Promise.withResolvers();
  const away = session.suggest(secondFile, fresh().signal, () => late.promise);
  session.switchEditor();
  late.resolve("stale");
  assert.equal(await away, "");
  assert.equal(session.matches(partial), false);
  assert.equal(session.matches(secondFile), false);
  assert.equal(await reuse(original), "hello");
  assert.deepEqual(paths, ["stream", "cache", "cache"]);
  t.mock.timers.tick(30_000);
  assert.equal(session.available, false);
});

test("a changed final stream prefix reports why the provisional text was withdrawn", async () => {
  for (const [final, stop, expected] of [
    ["different", "server", "mismatch"],
    ["", "suffix", "suffix"],
    ["he", "marker", "exhausted"],
  ]) {
    const session = new Session();
    const worker = Promise.withResolvers();
    const caller = fresh();
    const first = session.suggest(gap, caller.signal, async (_, progress, dispatch, stopped) => {
      dispatch();
      progress("hello");
      const text = await worker.promise;
      stopped(stop);
      return text;
    });
    caller.abort();
    assert.equal(await first, "");
    const reasons = [];
    const next = session.suggest(
      { ...gap, left: gap.left + "he" },
      fresh().signal,
      () => assert.fail("unexpected dispatch"),
      undefined,
      true,
      (reason) => reasons.push(reason),
    );
    worker.resolve(final);
    assert.equal(await next, "");
    assert.deepEqual(reasons, [expected]);
    session.clear();
  }
});

test("an exhausted handoff leaves the original suggestion available on undo", async () => {
  const session = new Session(() => "moderate");
  const original = { ...gap, historyVersion: 0 };
  const typed = { ...original, left: original.left + "value" };
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const first = session.suggest(original, fresh().signal, async (_, progress) => {
    progress("value");
    return pending;
  });
  const unexpected = () => assert.fail("unexpected dispatch");
  const second = session.suggest(typed, fresh().signal, unexpected);
  finish("value");
  assert.deepEqual(await Promise.all([first, second]), ["", ""]);
  assert.equal(session.discardResult(typed), false);
  assert.equal(await session.suggest(original, fresh().signal, unexpected), "value");
  session.clear();
});
