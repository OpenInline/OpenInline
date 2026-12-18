const { test } = require("node:test");
const assert = require("node:assert/strict");
const { complete, models, ResponseError } = require("../out/transport");
const { messageBody } = require("../out/anthropic");
const { SessionPrice } = require("../out/pricing");

const server = {
  base: "https://example.org/v1",
  allowRemote: true,
  key: "test",
  apiMode: "anthropic",
};
const prompt = {
  instructions: "Replace marker",
  input: "before <marker> after",
  marker: "<marker>",
};
const settings = { maxTokens: 24, temperature: 0.5, serviceTier: "fast" };
const signal = new AbortController().signal;

function events(...items) {
  return items.map((e) => "data: " + JSON.stringify(e) + "\n\n").join("");
}

async function collect(stream) {
  let result = "";
  for await (const part of stream) result += part;
  return result;
}

test("Messages discovery and streaming use the endpoint key and only return visible text", async (t) => {
  const start = {
    type: "message_start",
    message: { usage: { input_tokens: 5, output_tokens: 1, cache_read_input_tokens: 2 } },
  };
  const frames = events(
    { type: "ping" },
    start,
    { type: "content_block_start", content_block: { type: "thinking", thinking: "hidden" } },
    { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "hidden" } },
    { type: "content_block_start", content_block: { type: "text", text: "é" } },
    { type: "content_block_delta", delta: { type: "text_delta", text: "cho" } },
    { type: "message_delta", usage: { output_tokens: 3 }, delta: { stop_reason: "max_tokens" } },
    { type: "message_stop" },
  );
  t.mock.method(global, "fetch", async (url, req) => {
    assert.equal(req.headers.get("x-api-key"), "test");
    assert.equal(req.headers.get("anthropic-version"), "2023-06-01");
    assert.equal(req.headers.has("authorization"), false);
    assert.equal(req.redirect, "error");
    if (url.endsWith("/models")) return Response.json({ data: [{ id: "claude-haiku-5-5" }] });
    assert.equal(url, server.base + "/messages");
    assert.deepEqual(JSON.parse(req.body), {
      model: "claude-haiku-5-5",
      system: prompt.instructions,
      messages: [{ role: "user", content: prompt.input }],
      stream: true,
      max_tokens: 24,
      thinking: { type: "disabled" },
      output_config: { effort: "low" },
    });
    return new Response(
      new ReadableStream({
        start(c) {
          for (const byte of Buffer.from(frames)) c.enqueue(Uint8Array.of(byte));
          c.close();
        },
      }),
    );
  });
  assert.deepEqual(await models(server, signal), ["claude-haiku-5-5"]);
  let usage,
    limited = false;
  const text = await collect(
    complete(
      server,
      "claude-haiku-5-5",
      prompt,
      signal,
      settings,
      (u) => (usage = u),
      () => (limited = true),
    ),
  );
  assert.equal(text, "écho");
  assert.equal(limited, true);
  assert.deepEqual(usage, { input_tokens: 5, output_tokens: 3, cache_read_input_tokens: 2 });
});

test("Messages rejects broken streams, refusals and tool-only finishes", async (t) => {
  const start = { type: "message_start", message: {} };
  const stop = { type: "message_stop" };
  let response;
  t.mock.method(global, "fetch", async () => new Response(response));
  for (const seq of [
    [stop],
    [start],
    [start, start],
    [start, { type: "error" }],
    [start, stop],
    ...["refusal", "tool_use"].map((stop_reason) => [
      start,
      { type: "message_delta", delta: { stop_reason } },
      stop,
    ]),
  ]) {
    response = events(...seq);
    await assert.rejects(
      collect(complete(server, "other", prompt, signal, settings)),
      ResponseError,
    );
  }
});

test("Claude generation settings are model-specific and prefill stays out of Messages", () => {
  const body = (model) => messageBody(model, prompt, 24, "standard");
  assert.deepEqual(body("claude-sonnet-5-5").thinking, { type: "between_tools" });
  assert.equal(body("claude-haiku-4-5-20251001").temperature, 0);
  assert.equal(body("claude-haiku-4-5").messages.length, 1);
  assert.equal(body("other").thinking, undefined);
  assert.equal(messageBody("claude-opus-5-5", prompt, 24, "fast").speed, "fast");
});

test("built-in token rates are scoped to model, provider, speed and receipt", (t) => {
  const price = (model, apiMode, serviceTier, actual, overrides = {}) => {
    const p = new SessionPrice();
    const record = p.start(model, true, { apiMode, serviceTier, ...overrides });
    record?.({ input_tokens: 1e6, output_tokens: 0 }, actual);
    return p.usd;
  };
  t.mock.method(Date, "now", () => Date.UTC(2026, 11, 18));
  for (const [model, input, fast, ultra] of [
    ["gpt-6-luna", 0.1, 0.2, 0.1],
    ["gpt-6.1-terra", 1, 2, 1],
    ["gpt-6.1-sol", 2, 4, 12],
    ["gpt-6.2-sol", 2, 4, 6],
    ["claude-haiku-4-5", 1, 1, 1],
    ["claude-haiku-4-5-20251001", 1, 1, 1],
    ["claude-haiku-5-5", 0.1, 0.1, 0.1],
    ["claude-sonnet-5-5", 2, 2, 2],
    ["claude-opus-5-5", 4, 8, 4],
  ]) {
    const anthropic = model.startsWith("claude");
    const mode = anthropic ? "anthropic" : "responses";
    assert.equal(price(model, mode), input);
    assert.equal(price(model, mode, "fast"), fast);
    assert.equal(price(model, mode, "ultrafast"), ultra);
    assert.equal(price(model, mode, "fast", "default"), input);
    assert.equal(price(model, mode, "fast", undefined, { inputPricePerMillion: 3 }), 3);
    assert.equal(price(model, anthropic ? "responses" : "anthropic"), 0);
  }
  Date.now.mock.mockImplementation(() => Date.UTC(2027, 2, 1, 8));
  assert.equal(price("gpt-6.2-sol", "responses", "ultrafast"), 12);
});

test("Claude cache buckets add to uncached input, and invalid totals stay unpriced", () => {
  const p = new SessionPrice();
  const record = p.start("claude-sonnet-5-5", true, { apiMode: "anthropic" });
  const usage = {
    input_tokens: 2,
    cache_read_input_tokens: 10,
    cache_creation_input_tokens: 8,
    cache_creation: { ephemeral_5m_input_tokens: 3, ephemeral_1h_input_tokens: 4 },
    output_tokens: 1,
  };
  record(usage);
  assert.equal(p.receipts, 0);
  record({ ...usage, cache_creation_input_tokens: 7 });
  assert.equal(p.usd, (4 + 1 + 7.5 + 16 + 10) / 1e6);
});

test("a Messages start count alone cannot price a completed suggestion", async (t) => {
  const frames = events(
    { type: "message_start", message: { usage: { input_tokens: 10, output_tokens: 1 } } },
    { type: "content_block_delta", delta: { type: "text_delta", text: "return a + b" } },
    { type: "message_delta", delta: { stop_reason: "end_turn" } },
    { type: "message_stop" },
  );
  t.mock.method(global, "fetch", async () => new Response(frames));
  const price = new SessionPrice();
  const model = "claude-haiku-5-5";
  const record = price.start(model, true, { apiMode: "anthropic" });
  assert.equal(
    await collect(complete(server, model, prompt, signal, settings, record)),
    "return a + b",
  );
  assert.equal(price.pricedRequests, 1);
  assert.equal(price.receipts, 0);
});

test("Claude discovery follows encoded cursors on the configured host only", async (t) => {
  const pages = [
    { data: [{ id: "first" }], has_more: true, last_id: "page &/2" },
    { data: [{ id: "first" }, { id: "second" }], has_more: false },
  ];
  const calls = t.mock.method(global, "fetch", async (url, req) => {
    assert.equal(req.headers.get("x-api-key"), "test");
    assert.equal(req.signal, signal);
    return Response.json(pages.shift());
  });
  assert.deepEqual(await models(server, signal), ["first", "second"]);
  assert.deepEqual(
    calls.mock.calls.map((c) => c.arguments[0]),
    [server.base + "/models", server.base + "/models?after_id=page%20%26%2F2"],
  );
});

test("Claude discovery bounds the whole listing and rejects broken pagination", async (t) => {
  let page;
  const calls = t.mock.method(global, "fetch", async () => Response.json(page));
  for (const last_id of [undefined, "", "repeated"]) {
    page = { data: [{ id: "model" }], has_more: true, last_id };
    await assert.rejects(models(server, signal), ResponseError);
  }
  assert.equal(calls.mock.callCount(), 4);
  let i = 0;
  calls.mock.mockImplementation(async () =>
    Response.json({ data: [{ id: "x".repeat(540000) }], has_more: ++i === 1, last_id: "second" }),
  );
  await assert.rejects(models(server, signal), ResponseError);
});

test("cancelled Responses with reported usage are priced without offering text", async (t) => {
  const price = new SessionPrice();
  const record = price.start("gpt-6-luna", true, { apiMode: "responses" });
  t.mock.method(
    global,
    "fetch",
    async () =>
      new Response(
        events({
          type: "response.cancelled",
          response: { service_tier: "fast", usage: { input_tokens: 100, output_tokens: 10 } },
        }),
      ),
  );
  await assert.rejects(
    collect(
      complete({ ...server, apiMode: "responses" }, "gpt-6-luna", prompt, signal, settings, record),
    ),
    ResponseError,
  );
  assert.equal(price.receipts, 1);
  assert.equal(price.usd, 30 / 1e6);
});

test("a buffered Claude refusal beats a local stop without waiting for another read", async (t) => {
  const { generate } = require("../out/generation");
  const gap = { left: "", right: "" };
  const start = events(
    { type: "message_start", message: {} },
    {
      type: "content_block_delta",
      delta: { type: "text_delta", text: "Sorry, I cannot assist.\nMore information." },
    },
  );
  let tail = "";
  const fetch = t.mock.method(
    global,
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(Buffer.from(start + tail));
          },
        }),
      ),
  );
  const run = () =>
    generate(
      server,
      { ...settings, model: "claude-haiku-5-5", multiline: "singleLine" },
      prompt,
      signal,
      gap,
      "go",
      () => {},
    );
  assert.equal(await run(), "Sorry, I cannot assist.");
  tail = events(
    { type: "message_delta", delta: { stop_reason: "refusal" } },
    { type: "message_stop" },
  );
  await assert.rejects(run(), ResponseError);
  tail = events({ type: "error" });
  await assert.rejects(run(), ResponseError);
  assert.equal(fetch.mock.callCount(), 3);
});

test("model pagination stops on cancellation and is limited to Messages", async (t) => {
  const abort = new AbortController();
  const calls = t.mock.method(globalThis, "fetch", async () => {
    abort.abort();
    return Response.json({ data: [{ id: "example" }], has_more: true, last_id: "example" });
  });
  await assert.rejects(models(server, abort.signal), { name: "AbortError" });
  assert.equal(calls.mock.callCount(), 1);
  assert.deepEqual(await models({ ...server, apiMode: "responses" }, signal), ["example"]);
  assert.equal(calls.mock.callCount(), 2);
});

test("a buffered refusal on Markdown cannot become a finished sentence", async (t) => {
  const { generate } = require("../out/generation");
  const body = events(
    { type: "message_start", message: {} },
    {
      type: "content_block_delta",
      delta: { type: "text_delta", text: "Sorry, I cannot assist.\nMore information." },
    },
    { type: "message_delta", delta: { stop_reason: "refusal" } },
  );
  t.mock.method(global, "fetch", async () => new Response(body));
  await assert.rejects(
    generate(
      server,
      { ...settings, model: "claude-sonnet-5-5", multiline: "auto" },
      prompt,
      signal,
      { left: "", right: "" },
      "markdown",
      () => {},
    ),
    ResponseError,
  );
});
