const { test } = require("node:test");
const assert = require("node:assert/strict");
const { generate } = require("../out/generation");
const { infillPrompt } = require("../out/infill");
const frozen = require("../benchmarks/openai/frozen.cjs");
const luna = require("../benchmarks/openai/luna.cjs");

const usage = { input_tokens: 10, output_tokens: 4 };
const model = "gpt-6-luna";
const options = { model, maxTokens: 128, temperature: 0, multiline: "auto" };

function stream(parts) {
  const events = parts.map((delta) => ({ type: "response.output_text.delta", delta }));
  events.push({ type: "response.completed", response: { usage, service_tier: "default" } });
  return new Response(events.map((event) => "data: " + JSON.stringify(event) + "\n\n").join(""));
}

test("frozen Responses replay and editor agree on recorded deltas through the first local stop", async (t) => {
  let parts;
  t.mock.method(globalThis, "fetch", async () => stream(parts));

  for (const [language, left, right, deltas, expected] of [
    ["go", "return ", "", ["a", "<|insert_", "here|>"], ""],
    ["go", "// Example: <|insert_here|>\n// ", "", ["<|insert_", "here_1|>"], ""],
    ["go", "// Example: <|insert_here|>\n// ", "", ["<|insert_", "here|>"], "<|insert_here|>"],
    ["go", "return len(", ")\n}", ["items", ")\n", "<|insert_here|>"], "items"],
    ["go", "return ", "", ["x".repeat(4095), "🌱"], "x".repeat(4095)],
    ["markdown", "See ", "", ["!", "[status](./build.svg)", "\nIgnored"], "![status](./build.svg)"],
    ["markdown", "", "", ["Done?", " More", "<|insert_here|>"], "Done?"],
  ]) {
    parts = deltas;
    const gap = { left, right };
    const prompt = infillPrompt(language, gap);
    const editor = await generate(
      { base: "http://localhost/v1" },
      options,
      prompt,
      new AbortController().signal,
      gap,
      language,
      () => {},
    );

    const { requests } = frozen.plan([{ language, id: 1, gap }]);
    const result = await frozen.trial(requests[0], "fake");
    assert.equal(editor, expected);
    assert.equal(result.text, editor);
    assert.deepEqual(result.usage, usage);
    assert.ok(result.first <= result.ready && result.ready <= result.elapsed);
  }
});

test("frozen replay reads terminal usage when the server closes on the last event", async (t) => {
  const gap = { left: "return ", right: "" };
  const { requests } = frozen.plan([{ language: "go", id: 1, gap }]);
  const body = (await stream(["result"]).text()).trimEnd();
  t.mock.method(globalThis, "fetch", async () => new Response(body));
  const result = await frozen.trial(requests[0], "fake");
  assert.equal(result.text, "result");
  assert.deepEqual(result.usage, usage);
});

test("a frozen run can close at the local stop without waiting for usage", async (t) => {
  let closed = false;
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            const event = { type: "response.output_text.delta", delta: "Done! More" };
            controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify(event) + "\n\n"));
          },
          cancel() {
            closed = true;
          },
        }),
      ),
  );

  const gap = { left: "", right: "" };
  const { requests } = frozen.plan([{ language: "markdown", id: 1, gap }], false);
  const result = await frozen.trial(requests[0], "fake");
  assert.equal(result.text, "Done!");
  assert.equal(result.usage, undefined);
  assert.equal(closed, true);
});

test("a missing receipt never discards a locally completed insertion", async (t) => {
  const gap = { left: "", right: "" };
  const { requests } = frozen.plan([{ language: "markdown", id: 1, gap }]);
  let events;
  t.mock.method(globalThis, "fetch", async () => {
    const data = events.map((event) => "data: " + JSON.stringify(event) + "\n\n");
    return new Response(data.join(""));
  });

  const done = { type: "response.output_text.delta", delta: "Done! More" };
  const failed = { type: "response.failed" };
  const refused = { type: "response.refusal.delta" };
  const terminal = { type: "response.completed", response: { usage } };

  for (const tail of [[], [failed], [{ type: "response.completed", response: {} }]]) {
    events = [done, ...tail];
    const result = await frozen.trial(requests[0], "fake");
    assert.equal(result.text, "Done!");
    assert.equal(result.receiptError, "Missing usage");
    assert.equal(result.usage, undefined);
    assert.equal(result.error, undefined);
  }

  events = [refused, done, terminal];
  const refusal = await frozen.trial(requests[0], "fake");
  assert.equal(refusal.error, "Refusal");
  assert.equal(refusal.text, "");

  events = [{ ...done, delta: "Unfinished" }, failed];
  await assert.rejects(frozen.trial(requests[0], "fake"), /Unsuccessful stream/);
});

test("nonstreaming Responses replay suppresses only the selected cursor marker", async (t) => {
  const row = { id: 1, left: "// Example: <|insert_here|>\n// ", right: "" };
  let text;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      model,
      status: "completed",
      output: [{ content: [{ type: "output_text", text }] }],
      usage,
    }),
  );

  text = "before <|insert_here_1|>";
  assert.equal((await luna.trial("go", row, "fake", model)).text, "");
  text = "<|insert_here|>";
  assert.equal((await luna.trial("go", row, "fake", model)).text, text);
});

test("frozen resumes require the same prompt, settings and complete fixture revision", () => {
  const row = { language: "go", id: 1, gap: { left: "return ", right: "" }, revision: "v1" };
  const other = { ...row, id: 2 };
  const sweep = frozen.plan([row, other]);
  const result = { language: "go", id: 1, model, fingerprint: sweep.fingerprint, text: "x" };
  const previous = JSON.stringify(result) + "\n";

  assert.equal(frozen.resume(previous, frozen.plan([row, other])).size, 1);
  for (const changed of [
    frozen.plan([{ ...row, gap: { ...row.gap, left: "return y + " } }, other]),
    frozen.plan([row, other], false),
    frozen.plan([row, other], true, "other-processor"),
    frozen.plan([row, { ...other, revision: "v2" }]),
  ]) {
    assert.throws(() => frozen.resume(previous, changed), /fingerprint/);
  }

  assert.throws(() => frozen.resume("{}\n", sweep), /fingerprint/);
  const incomplete = JSON.stringify({ ...result, text: undefined }) + "\n";
  assert.throws(() => frozen.resume(incomplete, sweep), /Missing completion/);
  assert.throws(() => frozen.resume(previous + previous, sweep), /duplicate/);
  assert.throws(() => frozen.resume(previous.trimEnd(), sweep), /Incomplete/);
});
