const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { once } = require("node:events");
const { runRequest } = require("../out/generation");
const { Metrics } = require("../out/metrics");
const {
  endpoint,
  models,
  complete,
  HttpError,
  failureStatus,
  ResponseError,
} = require("../out/transport");

async function withServer(t, handle) {
  const http = createServer(handle);
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  t.after(() => {
    http.closeAllConnections();
    http.close();
  });
  return { base: "http://127.0.0.1:" + http.address().port + "/v1/", key: "test" };
}
test("waiting for optional FIM usage cannot time out a finished insertion", async (t) => {
  let finish = true;
  const server = await withServer(t, (_, res) => {
    res.write(
      "data: " +
        JSON.stringify({ choices: [{ text: "total", finish_reason: finish ? "stop" : null }] }) +
        "\n\n",
    );
    // Leave the connection open with no receipt or terminator.
  });
  const metrics = new Metrics();
  const request = (timeoutMs, controller = new AbortController(), progress = () => {}) =>
    runRequest(
      server,
      {
        model: "local",
        maxTokens: 64,
        temperature: 0,
        multiline: "auto",
        inputPricePerMillion: 1,
        timeoutMs,
      },
      "prompt",
      controller.signal,
      { left: "return ", right: "\n}" },
      "go",
      progress,
      metrics,
    );
  assert.equal(await request(1500), "total");
  assert.equal(metrics.timeouts, 0);
  assert.equal(metrics.price.receipts, 0);
  assert.equal(metrics.price.pricedRequests, 1);
  const cancel = new AbortController();
  await assert.rejects(
    request(1500, cancel, () => setImmediate(() => cancel.abort())),
    { name: "AbortError" },
  );
  assert.equal(metrics.abortedAfterText, 1);
  finish = false;
  await assert.rejects(request(150), { name: "TimeoutError" });
  assert.equal(metrics.timeouts, 1);
});

test("restrict origins, credentials and redirects", async (t) => {
  for (const value of [
    "https://localhost.example",
    "file:///tmp",
    "http://user@localhost",
    "http://localhost?url=x",
    "http://[::2]",
  ]) {
    assert.throws(() => endpoint(value));
  }
  assert.equal(endpoint("http://[::1]:123/v1/"), "http://[::1]:123/v1");
  let count = 0;
  const s = await withServer(t, (_, res) => {
    count++;
    res.writeHead(307, { Location: "/elsewhere" });
    res.end();
  });
  await assert.rejects(models(s, AbortSignal.timeout(1000)));
  assert.equal(count, 1);
});
test("stream Unicode across byte and frame boundaries and retain whitespace", async (t) => {
  const s = await withServer(t, (req, res) => {
    assert.equal(req.headers.authorization, "Bearer test");
    if (req.url === "/v1/models") return res.end('{"data":[{"id":"model"}]}');
    assert.equal(req.url, "/v1/completions");
    const bytes = Buffer.from(
      ':ping\r\ndata: {"choices":[{"text":"\\t雪"}]}\r\n\r\ndata: {"choices":[{"text":"☃ "}]}\n\ndata: [DONE]\n\n',
    );
    const i = bytes.indexOf("雪");
    res.write(bytes.subarray(0, i + 1));
    setImmediate(() => res.end(bytes.subarray(i + 1)));
  });
  assert.deepEqual(await models(s, AbortSignal.timeout(1000)), ["model"]);
  const parts = await Array.fromAsync(complete(s, "model", "prompt", AbortSignal.timeout(1000)));
  assert.deepEqual(parts, ["\t雪", "☃ "]);
});
test("aborting a live request closes the worker connection", async (t) => {
  let closed;
  const s = await withServer(t, (_, res) => {
    closed = once(res, "close");
    res.write('data: {"choices":[{"text":"a"}]}\n\n');
  });
  const abort = new AbortController();
  const stream = complete(s, "m", "p", abort.signal);
  assert.equal((await stream.next()).value, "a");
  abort.abort();
  await assert.rejects(stream.next(), { name: "AbortError" });
  await closed;
});
test("errors never disclose server bodies, prompts or credentials", async (t) => {
  const s = await withServer(t, (_, res) => {
    res.writeHead(401);
    res.end("private");
  });
  await assert.rejects(
    models(s, AbortSignal.timeout(1000)),
    (e) => e instanceof HttpError && e.status === 401 && !e.message.includes("private"),
  );
});

test("accept a single JSON completion and reject interrupted SSE", async (t) => {
  const s = await withServer(t, (req, res) => {
    if (req.url === "/v1/completions") res.end(JSON.stringify({ choices: [{ text: "\thello" }] }));
    else res.end('data: {"choices":[{"text":"incomplete"}]}\n\n');
  });
  const signal = AbortSignal.timeout(1000);
  assert.deepEqual(await Array.fromAsync(complete(s, "local", "prompt", signal)), ["\thello"]);
  await assert.rejects(
    Array.fromAsync(complete({ ...s, base: s.base + "broken" }, "local", "prompt", signal)),
    /Incomplete/,
  );
});

test("a complete final event needs no trailing newline, but a delta alone is incomplete", async (t) => {
  const server = { base: "http://localhost/v1" };
  const prompt = { instructions: "fill", input: "example" };
  const signal = new AbortController().signal;
  let body;
  t.mock.method(globalThis, "fetch", async () => new Response(body));

  const delta = 'data: {"choices":[{"text":"one"}]}';
  const finished = 'data: {"choices":[{"text":" two","finish_reason":"stop"}]}';
  const responseDelta = 'data: {"type":"response.output_text.delta","delta":"one"}';
  for (const separator of ["\n", "\r\n", "\r"]) {
    body = delta + separator + separator + finished;
    assert.deepEqual(await Array.fromAsync(complete(server, "local", "fill", signal)), [
      "one",
      " two",
    ]);

    body = responseDelta + separator + separator + 'data: {"type":"response.completed"}';
    assert.deepEqual(await Array.fromAsync(complete(server, "local", prompt, signal)), ["one"]);
  }

  body = delta;
  await assert.rejects(Array.fromAsync(complete(server, "local", "fill", signal)), ResponseError);
  body = responseDelta;
  await assert.rejects(Array.fromAsync(complete(server, "local", prompt, signal)), ResponseError);
});

test("failed or filtered FIM responses never complete an insertion", async (t) => {
  const server = { base: "http://localhost/v1" };
  let body;
  t.mock.method(globalThis, "fetch", async () => new Response(body));
  for (const reason of ["content_filter", "error", "cancelled", "failed", false]) {
    const final = JSON.stringify({ choices: [{ text: "partial", finish_reason: reason }] });
    for (body of [final, 'data: {"choices":[{"text":"start"}]}\n\ndata: ' + final + "\n\n"]) {
      const stream = complete(server, "local", "fill", new AbortController().signal);
      await assert.rejects(Array.fromAsync(stream), ResponseError);
    }
  }
});

test("reject malformed response frames without disclosing the body", async (t) => {
  const s = await withServer(t, (_, res) =>
    res.end('data: {"error":{"message":"secret body"}}\n\n'),
  );
  await assert.rejects(
    Array.fromAsync(complete(s, "local", "prompt", AbortSignal.timeout(1000))),
    /Invalid completion response/,
  );
});

test("classify malformed stream data separately from connection failures", async (t) => {
  const frames = [
    null,
    { choices: [{ text: { value: "private" }, finish_reason: "stop" }] },
    { choices: [{ finish_reason: "stop" }] },
  ];
  const s = await withServer(t, (_, res) =>
    res.end("data: " + JSON.stringify(frames.shift()) + "\n\n"),
  );
  const read = () => Array.fromAsync(complete(s, "local", "prompt", AbortSignal.timeout(1000)));
  await assert.rejects(read(), ResponseError);
  await assert.rejects(read(), ResponseError);
  assert.deepEqual(await read(), []);
});

test("request status distinguishes failures without exposing error details", () => {
  assert.equal(failureStatus(new HttpError(503)), "HTTP 503");
  assert.equal(failureStatus(new DOMException("slow", "TimeoutError")), "Timed out");
  assert.equal(failureStatus(new ResponseError("server text")), "Invalid response");
  assert.equal(failureStatus(new SyntaxError("payload")), "Invalid response");
  assert.equal(failureStatus(new TypeError("network details")), "Disconnected");
});

test("Responses sends the cursor prompt and forwards only output text deltas", async (t) => {
  const { infillPrompt } = require("../out/infill");
  const prompt = infillPrompt("go", { left: "\treturn ", right: "\r\n}" }, [
    { name: "types.go", text: "// <|insert_here|>" },
  ]);
  assert.ok(prompt.input.endsWith("\treturn <|insert_here_1|>\r\n}"));
  const s = await withServer(t, async (req, res) => {
    assert.equal(req.url, "/v1/responses");
    assert.equal(req.headers.authorization, "Bearer test");
    let raw = "";
    for await (const part of req) raw += part;
    assert.deepEqual(JSON.parse(raw), {
      model: "gpt-6-luna",
      input: prompt.input,
      instructions: prompt.instructions,
      stream: true,
      store: false,
      max_output_tokens: 24,
      reasoning: { effort: "none" },
    });
    for (const event of [
      { type: "response.created" },
      { type: "response.reasoning_summary_text.delta", delta: "ignore" },
      { type: "response.output_text.delta", delta: "\t雪" },
      { type: "response.output_text.done", text: "\t雪" },
      {
        type: "response.incomplete",
        response: { incomplete_details: { reason: "max_output_tokens" } },
      },
    ])
      res.write("event: " + event.type + "\r\ndata: " + JSON.stringify(event) + "\r\n\r\n");
    res.end();
  });
  assert.deepEqual(
    await Array.fromAsync(
      complete(s, "gpt-6-luna", prompt, AbortSignal.timeout(1500), {
        maxTokens: 24,
        temperature: 0,
      }),
    ),
    ["\t雪"],
  );
});

test("Responses closes an active stream when aborted after the first delta", async (t) => {
  let closed;
  const s = await withServer(t, (_, res) => {
    closed = once(res, "close");
    res.write('data: {"type":"response.output_text.delta","delta":"first"}\n\n');
  });
  const abort = new AbortController();
  const stream = complete(s, "model", { instructions: "fill", input: "test" }, abort.signal);
  assert.equal((await stream.next()).value, "first");
  abort.abort();
  await assert.rejects(stream.next(), { name: "AbortError" });
  await closed;
});

test("Responses rejects failed, filtered and truncated streams", async (t) => {
  for (const event of [
    { type: "response.failed" },
    { type: "response.incomplete", response: { incomplete_details: { reason: "content_filter" } } },
    { type: "response.output_text.delta", delta: "unfinished" },
  ]) {
    const s = await withServer(t, (_, res) => res.end("data: " + JSON.stringify(event) + "\n\n"));
    await assert.rejects(
      Array.fromAsync(
        complete(s, "model", { instructions: "fill", input: "x" }, AbortSignal.timeout(1000)),
      ),
      ResponseError,
    );
  }
});

test("classify an empty HTTP 204 and malformed UTF-8 as invalid server responses", async (t) => {
  const replies = [null, Buffer.from([0xc3, 0x28]), Buffer.from([0xe2, 0x82])];
  const server = await withServer(t, (_, res) => {
    const body = replies.shift();
    res.writeHead(body ? 200 : 204);
    res.end(body);
  });
  for (let i = 0; i < 3; i++)
    await assert.rejects(
      Array.fromAsync(complete(server, "local", "synthetic", AbortSignal.timeout(1000))),
      (error) => failureStatus(error) === "Invalid response",
    );
});
