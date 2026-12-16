const { test } = require("node:test");
const assert = require("node:assert/strict");
const { generate } = require("../out/generation");
const { ResponseError } = require("../out/transport");
const { Session } = require("../out/session");

const config = { model: "test", maxTokens: 4, temperature: 0, multiline: "auto" };
const server = { base: "http://127.0.0.1:1/v1" };
const gap = { left: "    ", right: "", scope: "test" };
const frame = (value) => "data: " + JSON.stringify(value) + "\n\n";
const choice = (text, finish_reason = null) => ({ choices: [{ text, finish_reason }] });

async function request({ prompt = "test", rule = "java", usage } = {}) {
  const previews = [],
    events = [];
  const text = await generate(
    server,
    config,
    prompt,
    new AbortController().signal,
    gap,
    rule,
    (value) => previews.push(value),
    (event) => events.push(event),
    usage,
  );
  assert.equal(previews.at(-1), text);
  return [text, events.at(-1)];
}

test("Java requires explicit truncation, including plain JSON and the final SSE delta", async (t) => {
  let reply;
  t.mock.method(globalThis, "fetch", async () => new Response(reply));
  const raw = "emit(";
  for (const reason of ["length", "stop", null]) {
    const expected = reason === "length" ? ["", "limit"] : [raw, "server"];
    reply = JSON.stringify(choice(raw, reason));
    assert.deepEqual(await request(), expected);
    reply = frame(choice(raw, reason)) + "data: [DONE]\n\n";
    assert.deepEqual(await request(), expected);
    assert.deepEqual(await request({ rule: "javascript" }), [raw, "server"]);
  }
  reply = frame(choice(raw));
  await assert.rejects(request(), ResponseError);
});

test("Java limits respect earlier local stops and usage arriving after a length frame", async (t) => {
  let reply = frame(choice("if (ready) { work(); }\nmore(", "length"));
  t.mock.method(globalThis, "fetch", async () => new Response(reply));
  assert.deepEqual(await request(), ["if (ready) { work(); }", "block"]);
  reply =
    frame(choice("record();\nmore(")) +
    frame(choice("", "length")) +
    frame({ choices: [], usage: { completion_tokens: 4 } });
  let receipt;
  assert.deepEqual(
    await request({
      usage: (v) => {
        if (v) receipt = v;
      },
    }),
    ["record();", "limit"],
  );
  assert.deepEqual(receipt, { completion_tokens: 4 });
});

test("Responses token exhaustion reaches Java without changing successful completions", async (t) => {
  let reason;
  const prompt = { input: "test", instructions: "test" };
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        frame({ type: "response.output_text.delta", delta: "send(" }) +
          frame(
            reason
              ? { type: "response.incomplete", response: { incomplete_details: { reason } } }
              : { type: "response.completed" },
          ),
      ),
  );
  assert.deepEqual(await request({ prompt }), ["send(", "server"]);
  reason = "max_output_tokens";
  assert.deepEqual(await request({ prompt }), ["", "limit"]);
  reason = "content_filter";
  await assert.rejects(request({ prompt }), ResponseError);
});

test("a typed-through Java preview cannot restore a withheld completion from cache", async (t) => {
  const s = new Session();
  t.after(() => s.clear());
  const first = new AbortController(),
    next = new AbortController();
  const { promise: started, resolve } = Promise.withResolvers();
  const encoder = new TextEncoder();
  let stream;
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            stream = controller;
            stream.enqueue(encoder.encode(frame(choice("send("))));
          },
        }),
      ),
  );
  const pending = s.suggest(gap, first.signal, (signal, progress) =>
    generate(server, config, "test", signal, gap, "java", (value) => {
      progress(value);
      resolve();
    }),
  );
  await started;
  first.abort();
  const resumed = s.suggest({ ...gap, left: gap.left + "se" }, next.signal, () =>
    assert.fail("unexpected restart"),
  );
  stream.enqueue(encoder.encode(frame(choice("", "length"))));
  stream.close();
  assert.equal(await pending, "");
  assert.equal(await resumed, "");
  const fresh = await s.suggest(
    { ...gap, left: gap.left + "sen" },
    next.signal,
    async () => "fresh",
  );
  assert.equal(fresh, "fresh");
});
