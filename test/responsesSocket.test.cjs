const test = require("node:test");
const assert = require("node:assert/strict");
const { complete, ResponseError } = require("../out/transport");
const { ResponsesSocket } = require("../out/responsesSocket");
const { openAIBase } = require("../out/hosted");
const { setTimeout: sleep } = require("node:timers/promises");

function setup(t, behavior = "reply") {
  const sockets = [],
    http = [];
  const original = Object.getOwnPropertyDescriptor(global, "WebSocket");
  class Socket {
    readyState = 0;
    sent = [];
    constructor(url, options) {
      this.url = url;
      this.headers = options.headers;
      sockets.push(this);
      queueMicrotask(() => {
        if (behavior === "reject") this.onerror?.();
        else if (behavior !== "opening") {
          this.readyState = 1;
          this.onopen?.();
        }
      });
    }
    event(data) {
      this.onmessage?.({ data: JSON.stringify(data) });
    }
    close() {
      this.readyState = 3;
      this.onclose?.();
    }
    send(data) {
      this.sent.push(JSON.parse(data));
      if (behavior === "sendFailure") throw new Error("Write failed");
      if (behavior === "chain") {
        this.event({
          type: "response.created",
          response: { id: "new", previous_response_id: "old" },
        });
        return;
      }
      const id = "r" + this.sent.length;
      this.event({ type: "response.created", response: { id } });
      if (behavior === "drop") return this.close();
      if (behavior === "wait") return;
      this.event({
        type: "response.output_text.delta",
        delta: "hello",
        response_id: behavior === "stale" ? "prior" : id,
      });
      this.event({ type: "response.completed", response: { id } });
    }
  }
  Object.defineProperty(global, "WebSocket", { value: Socket, configurable: true });
  const server = {
    base: openAIBase,
    allowRemote: true,
    socket: new ResponsesSocket(),
    key: "sample",
  };
  t.after(() => {
    server.socket.reset();
    if (original) Object.defineProperty(global, "WebSocket", original);
    else delete global.WebSocket;
  });
  t.mock.method(global, "fetch", async (url, req) => {
    http.push(JSON.parse(req.body));
    return new Response(
      'data: {"type":"response.output_text.delta","delta":"http"}\n\ndata: {"type":"response.completed"}\n\n',
    );
  });
  const settings = { maxTokens: 24, responsesWebSocket: true, serviceTier: "fast" };
  async function request(signal = new AbortController().signal, model = "gpt-6.2-sol") {
    let text = "";
    const prompt = { input: "a", instructions: "b" };
    for await (const delta of complete(server, model, prompt, signal, settings)) text += delta;
    return text;
  }
  return { request, server, sockets, http, settings };
}

test("reuse one authenticated channel across independent prompts and reset on key change", async (t) => {
  const { server, request, http, sockets, settings } = setup(t);
  assert.equal(await request(), "hello");
  settings.serviceTier = "ultrafast";
  assert.equal(await request(), "hello");
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].url, "wss://api.openai.com/v1/responses");
  assert.equal(sockets[0].headers.Authorization, "Bearer sample");
  assert.deepEqual(sockets[0].sent[0], {
    type: "response.create",
    model: "gpt-6.2-sol",
    input: "a",
    instructions: "b",
    store: false,
    max_output_tokens: 24,
    reasoning: { effort: "low" },
    service_tier: "fast",
  });
  assert.equal(sockets[0].sent[1].service_tier, "ultrafast");
  assert.equal("previous_response_id" in sockets[0].sent[1], false);
  server.key = "replacement";
  await request();
  assert.equal(sockets[0].readyState, 3);
  assert.equal(sockets[1].headers.Authorization, "Bearer replacement");
  assert.equal(http.length, 0);
});

test("restrict sockets to explicit opt-in with the exact remote API base and permission", async (t) => {
  const { server, request, http, sockets, settings } = setup(t);
  server.allowRemote = false;
  await assert.rejects(request(), /remote address/);
  server.allowRemote = true;
  server.base = "https://api.openai.com.invalid/v1";
  assert.equal(await request(), "http");
  server.base = openAIBase;
  settings.responsesWebSocket = false;
  settings.serviceTier = "ultrafast";
  await request(undefined, "gpt-6.1-terra");
  assert.equal(http[1].service_tier, undefined);
  assert.equal(http[1].reasoning.effort, "none");
  await request(undefined, "custom");
  assert.equal(http[2].reasoning, undefined);
  assert.equal(sockets.length, 0);
});

test("a rejected upgrade falls back before dispatch and cools down", async (t) => {
  const { request, sockets, http } = setup(t, "reject");
  assert.equal(await request(), "http");
  assert.equal(await request(), "http");
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].sent.length, 0);
  assert.equal(http[0].stream, true);
  assert.equal(http[0].service_tier, "fast");
});

test("a reset during the handshake cancels rather than falling back", async (t) => {
  const { server, request, http } = setup(t, "opening");
  const active = request();
  server.socket.reset();
  await assert.rejects(active, { name: "AbortError" });
  assert.equal(http.length, 0);
});

for (const mode of ["drop", "stale", "chain", "sendFailure"]) {
  test("no retry after dispatch on " + mode, async (t) => {
    const { request, http, sockets } = setup(t, mode);
    await assert.rejects(
      request(),
      mode === "sendFailure"
        ? /WebSocket send failed/
        : mode === "drop"
          ? /disconnected/
          : ResponseError,
    );
    assert.equal(http.length, 0);
    assert.equal(sockets[0].readyState, 3);
  });
}

test("a busy connection cannot mix streams and abort releases the channel", async (t) => {
  const { request, http, sockets } = setup(t, "wait");
  const abort = new AbortController();
  const active = request(abort.signal);
  await sleep(0);
  assert.equal(await request(), "http");
  abort.abort();
  await assert.rejects(active, { name: "AbortError" });
  assert.equal(sockets[0].readyState, 3);
  assert.equal(http.length, 1);
});

test("completed HTTP answers return before EOF, with a bounded drain", async (t) => {
  const { request, settings } = setup(t);
  settings.responsesWebSocket = false;
  let closed = false;
  global.fetch = async () =>
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(Buffer.from('data: {"type":"response.completed"}\n\n'));
        },
        cancel() {
          closed = true;
        },
      }),
    );
  await request();
  assert.equal(closed, false);
  await sleep(110);
  assert.equal(closed, true);
});

test("cancelling a handshake does not report a nonexistent HTTPS dispatch", async (t) => {
  const { request, server, http } = setup(t, "opening");
  const controller = new AbortController();
  const pending = request(controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(http.length, 0);
  assert.equal(server.socket.lastTransport, undefined);
});

function sessionRequest(t, behavior) {
  const { server, settings, sockets, http } = setup(t, behavior);
  const { Session } = require("../out/session");
  const { Metrics } = require("../out/metrics");
  const { runRequest } = require("../out/generation");
  const session = new Session();
  const stats = new Metrics();
  const gap = { left: "return ", right: "", scope: "test" };
  const prompt = { input: "test", instructions: "fill" };
  const options = {
    ...settings,
    model: "gpt-6-luna",
    apiMode: "responses",
    multiline: "auto",
    timeoutMs: 3000,
  };
  t.after(() => session.clear());

  function suggest(caller) {
    return session.suggest(gap, caller.signal, (signal, progress, onDispatch) =>
      runRequest({ ...server, onDispatch }, options, prompt, signal, gap, "go", progress, stats),
    );
  }
  return { suggest, stats, sockets, http };
}

for (const outcome of ["open", "reject", "pending"]) {
  test(
    "editor cancellation before WebSocket dispatch prevents a late " + outcome + " from billing",
    async (t) => {
      const { suggest, stats, sockets, http } = sessionRequest(t, "opening");
      const caller = new AbortController();
      const first = suggest(caller);
      await sleep(0);
      const socket = sockets[0];
      const open = socket.onopen;
      const reject = socket.onerror;
      caller.abort();
      assert.equal(await first, "");
      if (outcome === "open") {
        socket.readyState = 1;
        open?.();
      } else if (outcome === "reject") reject?.();
      await sleep(0);
      assert.equal(socket.sent.length, 0);
      assert.equal(http.length, 0);
      assert.equal(stats.price.pricedRequests, 0);
    },
  );
}

test("editor cancellation after a WebSocket send still allows one billed handoff", async (t) => {
  const { suggest, stats, sockets, http } = sessionRequest(t, "wait");
  const caller = new AbortController();
  const first = suggest(caller);
  await sleep(0);
  assert.equal(sockets[0].sent.length, 1);
  caller.abort();
  const next = suggest(new AbortController());
  sockets[0].event({ type: "response.output_text.delta", delta: "value", response_id: "r1" });
  sockets[0].event({
    type: "response.completed",
    response: { id: "r1", usage: { input_tokens: 12, output_tokens: 1 } },
  });
  assert.deepEqual(await Promise.all([first, next]), ["", "value"]);
  assert.equal(stats.price.pricedRequests, 1);
  assert.equal(stats.price.receipts, 1);
  assert.equal(http.length, 0);
});

test("a pre-send WebSocket failure prices exactly one HTTPS fallback", async (t) => {
  const { suggest, stats, sockets, http } = sessionRequest(t, "reject");
  assert.equal(await suggest(new AbortController()), "http");
  assert.equal(sockets[0].sent.length, 0);
  assert.equal(http.length, 1);
  assert.equal(stats.price.pricedRequests, 1);
});
