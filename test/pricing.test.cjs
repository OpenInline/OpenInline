const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Metrics } = require("../out/metrics");
const { dashboardHtml } = require("../out/dashboard");
const { runRequest } = require("../out/generation");
const { complete, warmUp } = require("../out/transport");

test("price each request at dispatch, separating cache hits, writes and ordinary input", () => {
  const { price } = new Metrics();
  assert.equal(price.start("gpt-6-luna", false, {}), undefined);
  assert.equal(price.start("other", true, {}), undefined);
  const settings = { outputPricePerMillion: 2, inputPricePerMillion: 0 };
  const luna = price.start("gpt-6-luna", true, settings);
  settings.outputPricePerMillion = 4;
  const terra = price.start("gpt-6.1-terra", true, settings);
  const receipt = {
    input_tokens: 100,
    input_tokens_details: {
      cached_tokens: 10,
      cache_write_tokens: 50,
      cache_write_tokens_details: { ttl_12h_tokens: 40, ttl_30m_tokens: 10 },
    },
    output_tokens: 5,
    output_tokens_details: { reasoning_tokens: 3 },
  };
  terra({ ...receipt, input_tokens: 5 });
  assert.equal(price.receipts, 0);
  terra(receipt);
  luna(receipt);
  luna(receipt);
  assert.equal(price.receipts, 2);
  assert.equal(price.pricedRequests, 2);
  assert.ok(
    Math.abs(price.usd - (4 + 0.1 + 1.25 + 10 + 10 + 40 + 0.5 + 12.5 + 100 + 20) / 1e6) < 1e-15,
  );
});

test("session dashboard distinguishes missing Responses receipts from zero-priced requests", async (t) => {
  const m = new Metrics();
  const route = m.recordCall("gpt-6-luna", "go");
  let events;
  t.mock.method(
    global,
    "fetch",
    async () => new Response(events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join("")),
  );
  const go = () =>
    runRequest(
      { base: "http://localhost/v1" },
      { model: "gpt-6-luna", maxTokens: 64, temperature: 0, multiline: "auto", timeoutMs: 3000 },
      { instructions: "fill", input: "test" },
      new AbortController().signal,
      { left: "return len(", right: ")\n}" },
      "go",
      () => {},
      m,
      route,
    );
  events = [{ type: "response.output_text.delta", delta: "items)\n}" }];
  await go();
  assert.match(dashboardHtml(m), /Usage unavailable/);
  events = [
    {
      type: "response.incomplete",
      response: {
        incomplete_details: { reason: "max_output_tokens" },
        usage: { input_tokens: 100, output_tokens: 4 },
      },
    },
  ];
  await go();
  assert.match(dashboardHtml(m), /\$0\.000012 \(partial\)/);
  assert.match(dashboardHtml(m), /1 \/ 2/);
  assert.deepEqual(route.price, m.price);
  assert.equal(route.price.receipts, 1);
  assert.ok(route.percentile(0.5, "first") >= 0);
  assert.doesNotMatch(dashboardHtml(), /Session price/);
});

test("a generation deadline during the receipt grace period preserves finished text", async (t) => {
  const metrics = new Metrics();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(
    global,
    "fetch",
    async (_, { signal }) =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(
              new TextEncoder().encode(
                'data: {"choices":[{"text":"done","finish_reason":"stop"}]}\n\n',
              ),
            );
            signal.addEventListener("abort", () => c.error(signal.reason));
          },
        }),
      ),
  );
  const result = runRequest(
    { base: "http://localhost" },
    {
      model: "local",
      inputPricePerMillion: 1,
      maxTokens: 64,
      multiline: "auto",
      timeoutMs: 10,
      temperature: 0,
    },
    "prompt",
    new AbortController().signal,
    { left: "return ", right: "" },
    "go",
    () => {},
    metrics,
  );
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(10);
  assert.equal(await result, "done");
  assert.equal(metrics.timeouts, 0);
  assert.equal(metrics.price.receipts, 0);
});

test("cancellation after text wins over a receipt in the same chunk", async (t) => {
  const metrics = new Metrics();
  const controller = new AbortController();
  const frames = [
    { choices: [{ text: "total", finish_reason: "stop" }] },
    { choices: [], usage: { prompt_tokens: 2, completion_tokens: 1 } },
  ];
  t.mock.method(
    global,
    "fetch",
    async () =>
      new Response(frames.map((frame) => "data: " + JSON.stringify(frame) + "\n\n").join("")),
  );
  await assert.rejects(
    runRequest(
      { base: "http://localhost" },
      {
        model: "local",
        inputPricePerMillion: 1,
        maxTokens: 64,
        multiline: "auto",
        timeoutMs: 1000,
        temperature: 0,
      },
      "prompt",
      controller.signal,
      { left: "return ", right: "" },
      "go",
      () => controller.abort(),
      metrics,
    ),
    { name: "AbortError" },
  );
  assert.equal(metrics.abortedAfterText, 1);
  assert.equal(metrics.price.receipts, 0);
});

test("priced FIM accepts a trailing usage-only frame and an ordinary JSON response", async (t) => {
  const { price } = new Metrics();
  let body;
  t.mock.method(global, "fetch", async (_, init) => {
    assert.equal(JSON.parse(init.body).stream_options.include_usage, true);
    return new Response(body);
  });
  const usage = { prompt_tokens: 10, completion_tokens: 2 };
  const final = { choices: [{ text: "ok", finish_reason: "stop" }] };
  for (body of [
    "data: " +
      JSON.stringify(final) +
      "\n\ndata: " +
      JSON.stringify({ choices: [], usage }) +
      "\n\ndata: [DONE]\n\n",
    JSON.stringify({ ...final, usage }),
    "data: " + JSON.stringify(final) + "\n\ndata: " + JSON.stringify({ choices: [], usage }),
  ]) {
    let text = "";
    for await (const part of complete(
      { base: "http://localhost" },
      "local",
      "prompt",
      new AbortController().signal,
      undefined,
      price.start("local", false, { inputPricePerMillion: 1, outputPricePerMillion: 2 }),
    ))
      text += part;
    assert.equal(text, "ok");
  }
  assert.equal(price.receipts, 3);
  assert.equal(price.usd, 42 / 1e6);
});

test("a priced FIM warm-up reads its trailing receipt and finishes before socket close", async (t) => {
  const metrics = new Metrics();
  for (const separate of [false, true]) {
    let closed = false;
    const finish = { choices: [{ text: "a", finish_reason: "length" }] };
    const usage = { prompt_tokens: 10, completion_tokens: 1 };
    if (!separate) finish.usage = usage;
    const frames = separate ? [finish, { choices: [], usage }] : [finish];
    t.mock.method(
      global,
      "fetch",
      async () =>
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(
                new TextEncoder().encode(
                  frames.map((f) => "data: " + JSON.stringify(f) + "\n\n").join(""),
                ),
              );
            },
            cancel() {
              closed = true;
            },
          }),
        ),
    );
    await warmUp(
      { base: "http://localhost" },
      "local",
      new AbortController().signal,
      metrics.price.start("local", false, { inputPricePerMillion: 1 }),
    );
    assert.equal(closed, true);
  }
  assert.equal(metrics.price.receipts, 2);
  assert.equal(metrics.price.usd, 20 / 1e6);
});

test("price a receipt reporting only the long retention cache write count", () => {
  const { price } = new Metrics();
  price.start(
    "gpt-6-luna",
    true,
    {},
  )({
    input_tokens: 10,
    output_tokens: 0,
    input_tokens_details: { cache_write_tokens_details: { ttl_12h_tokens: 10 } },
  });
  assert.equal(price.receipts, 1);
  assert.equal(price.usd, 2.5 / 1e6);
});

test("session estimates reproduce the frozen Luna and Terra receipt costs", () => {
  const rows = require("node:fs")
    .readFileSync("benchmarks/openai/frozen-results.tsv", "utf8")
    .trimEnd()
    .split("\n")
    .slice(1);
  const sessions = new Map();
  for (const row of rows) {
    const [model, , , , , , , input, cached, short, long, output, usd] = row.split("\t");
    if (!sessions.has(model)) sessions.set(model, new Metrics().price);
    const price = sessions.get(model);
    const record = price.start(model, true, {});
    if (!usd) continue;
    const before = price.usd;
    record({
      input_tokens: Number(input),
      output_tokens: Number(output),
      input_tokens_details: {
        cached_tokens: Number(cached),
        cache_write_tokens_details: { ttl_30m_tokens: Number(short), ttl_12h_tokens: Number(long) },
      },
    });
    assert.equal((price.usd - before).toFixed(9), usd);
  }
  for (const [id, n, total] of [
    ["gpt-6-luna", 165, "0.016527"],
    ["gpt-6.1-terra", 167, "0.148413"],
  ]) {
    const price = sessions.get(id);
    assert.equal(price.pricedRequests, 167);
    assert.equal(price.receipts, n);
    assert.equal(price.usd.toFixed(6), total);
  }
});
