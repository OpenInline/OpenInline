const { test } = require("node:test");
const assert = require("node:assert/strict");
const { processGo, promptFor, windowFor } = require("../out/fim");
const { completionStream } = require("../out/completion");
const { generate } = require("../out/generation");
const { Metrics } = require("../out/metrics");
const { dashboardHtml } = require("../out/dashboard");
const { Session } = require("../out/session");

function replay(gap, parts, mode = "auto") {
  let raw = "",
    result;
  for (const part of parts) {
    raw += part;
    result = processGo(gap, raw, mode);
    if (result.stop) break;
  }
  return result.text;
}
test("Go stops are independent of batching, line endings and marker splits", () => {
  for (const eol of ["\n", "\r\n"]) {
    for (const [left, right, raw, want] of [
      ["func f() {\n\t", "", "work()\n}\n\nfunc extra() {\n}", "work()\n}"],
      ["func f() {\n\t", "", "s := `a\n}\nb`\n}\nfunc extra() {}", "s := `a\n}\nb`\n}"],
      [
        "func f() {\n\t",
        "\n}\n",
        "if ok {\n\t\twork()\n\t}\n}\n\nfunc extra() {}",
        "if ok {\n\t\twork()\n\t}",
      ],
      ["return len(", ")\n}", "items)\n}", "items"],
      ["return len(", ")\n}", "get(items))\n}", "get(items)"],
      ["return len(", ")\n}", "get(items)", "get(items)"],
      ["func f() {\n\t", "\n\treturn nil\n}", "work()\n\treturn nil\n}", "work()"],
      ["return a +", "\n}", "b<|endoftext|>unrelated", " b"],
    ]) {
      const convert = (s) => s.replaceAll("\n", eol);
      const gap = { left: convert(left), right: convert(right) },
        full = convert(raw);
      for (let i = 0; i <= full.length; i++)
        assert.equal(
          replay(gap, [full.slice(0, i), full.slice(i)]),
          want,
          JSON.stringify({ raw, i, eol }),
        );
      assert.equal(replay(gap, [...full]), want);
    }
  }
});
test("CRLF repeated lines stop early, multiline mode allows another function at EOF", () => {
  assert.equal(
    processGo(
      { left: "func f() {\r\n\t", right: "\r\n\treturn nil\r\n}" },
      "work()\n\treturn nil\n",
    ).reason,
    "suffix",
  );
  const text = "g()\n}\nfunc other() {}";
  assert.equal(replay({ left: "func f(){\n", right: "" }, [text], "multiline"), text);
});
test("shared generation reports actual received characters and closes a locally stopped stream", async (t) => {
  const observed = [],
    raw = "items)\n}";
  let closed = false;
  t.mock.method(
    global,
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(
              new TextEncoder().encode(
                "data: " + JSON.stringify({ choices: [{ text: raw }] }) + "\n\n",
              ),
            );
          },
          cancel() {
            closed = true;
          },
        }),
      ),
  );
  const result = await generate(
    { base: "http://localhost/v1" },
    { model: "test", maxTokens: 64, temperature: 0, multiline: "auto" },
    "test",
    new AbortController().signal,
    { left: "return len(", right: ")\n}" },
    "go",
    () => {},
    (...args) => observed.push(args),
  );
  assert.equal(result, "items");
  assert.equal(closed, true);
  assert.deepEqual(observed, [
    ["first", raw.length],
    ["suffix", 0],
  ]);
});
test("preview survives ordinary reattachment but divergent edits abort immediately", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = new Session(),
    a = new AbortController(),
    b = new AbortController();
  const snap = { left: "v", right: "", scope: "file" };
  let network;
  const first = s.suggest(snap, a.signal, (signal, progress) => {
    network = signal;
    progress("alue");
    return new Promise(() => {});
  });
  a.abort();
  await first;
  t.mock.timers.tick(50);
  assert.equal(network.aborted, false);
  const second = s.suggest({ ...snap, left: "va" }, b.signal, () => assert.fail("restarted"));
  t.mock.timers.tick(90);
  assert.equal(network.aborted, false);
  b.abort();
  await second;
  assert.equal(
    await s.suggest({ ...snap, left: "vx" }, new AbortController().signal, async () => "unrelated"),
    "unrelated",
  );
  assert.ok(network.aborted);
  s.clear();
});

test("generation records distinct transport failures and both cancellation phases", async (t) => {
  const { runRequest } = require("../out/generation");
  const metrics = new Metrics();
  let respond;
  t.mock.method(global, "fetch", async (_, options) => respond(options.signal));
  const invoke = (controller) =>
    runRequest(
      { base: "http://localhost/v1" },
      { model: "test", timeoutMs: 50, maxTokens: 16, temperature: 0, multiline: "auto" },
      "test",
      controller.signal,
      { left: "", right: "" },
      "go",
      () => {},
      metrics,
    );
  for (const [status, counter] of [
    [401, "authErrors"],
    [502, "httpErrors"],
    [200, "invalidResponses"],
  ]) {
    respond = () => new Response("data: broken\n\n", { status });
    await assert.rejects(invoke(new AbortController()));
    assert.equal(metrics[counter], 1);
  }
  respond = (signal) =>
    new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  await assert.rejects(invoke(new AbortController()), { name: "TimeoutError" });
  assert.equal(metrics.timeouts, 1);
  const early = new AbortController();
  const pending = invoke(early);
  early.abort();
  await assert.rejects(pending);
  assert.equal(metrics.abortedBeforeText, 1);
  const late = new AbortController();
  respond = (signal) =>
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode('data: {"choices":[{"text":"abc"}]}\n\n'));
          signal.addEventListener("abort", () => c.error(signal.reason));
          setImmediate(() => late.abort());
        },
      }),
    );
  await assert.rejects(invoke(late));
  assert.equal(metrics.abortedAfterText, 1);
  assert.equal(metrics.generatedChars, 3);
});

test("Go spacing and adaptive stopping ignore earlier closed literals and comments across stream splits", () => {
  const raw = 'b\n\tlog.Println("extra")';
  for (const preceding of [
    'type Item struct { ID int `json:"id"` }',
    "// A single backtick ` in a comment",
    "/* Example ` */",
    'var tick = "`"',
    "var tick = '`'",
    "var query = `first\n/* second`",
  ]) {
    const gap = { left: preceding + "\nfunc sum(a, b int) int {\n\treturn a +", right: "\n}" };
    assert.equal(processGo(gap, "b").text, " b");
    for (let i = 0; i <= raw.length; i++) {
      const append = completionStream(gap, "adaptive", "go");
      append(raw.slice(0, i));
      const result = append(raw.slice(i));
      assert.equal(result.text, " b", preceding);
      assert.equal(result.reason, "line");
    }
  }
});

test("a Go window can split a struct tag without changing spacing, stopping or the prompt", () => {
  const raw = "b\n\tother()";
  for (const size of [128, 3072, 8192]) {
    const end = "func add(a,b int) int {\n\treturn a +";
    const left =
      'type LocalOnly struct { ID int `json:"id"` }\n' +
      "//" +
      ".".repeat(size - end.length - 15) +
      "\n" +
      end;
    const gap = windowFor({ left, right: "\n}" }, "responsive", size === 3072 ? 0 : size);
    assert.equal(gap.left, left.slice(-size));
    assert.equal(gap.left.split("`").length, 2);
    assert.ok(!promptFor(gap, "qwen", [], "a.go").includes("LocalOnly"));
    for (let split = 0; split <= raw.length; split++) {
      const append = completionStream(gap, "adaptive", "go");
      append(raw.slice(0, split));
      assert.equal(append(raw.slice(split)).text, " b");
    }
  }
});

test("Go preserves local knowledge of a raw string or comment opened before the prompt", () => {
  for (const opening of ["var s = `", "/*"]) {
    const gap = windowFor({ left: opening + "example\nreturn a +", right: "\n}" }, "compact", 10);
    assert.equal(processGo(gap, "b\nnext", "adaptive").text, "b\nnext");
  }
});

test("Go preserves spacing and line breaks inside open multiline literals and comments", () => {
  for (const left of [
    "var s = `example\nreturn a +",
    "/* `example`\nreturn a +",
    "/*\nreturn a +",
  ]) {
    const append = completionStream({ left, right: "\n}" }, "adaptive", "go");
    assert.equal(append("b").text, "b");
    const result = append("\nnext");
    assert.equal(result.text, "b\nnext");
    assert.equal(result.stop, false);
  }
});

test("adaptive Go stopping preserves multiline constructs and skips the second statement", () => {
  for (const [left, right, output, expected] of [
    ["/* first\n * more", "\n}", " text\n */", " text\n */"],
    ["return foo.", "\n}", "Name\n\tmore()", "Name"],
    ["x := f(", "\n\treturn x", "arg)\r\n\tmore()", "arg)"],
    ["x := f(", "\n}", "arg,\n\tmore,\n)", "arg,\n\tmore,\n)"],
    ["if ok", "\n}", " {\n\tuse()\n}", " {\n\tuse()\n}"],
    ["x := ", "\n}", "[]int{\n 1,\n 2,\n}", "[]int{\n 1,\n 2,\n}"],
    ["x := one ", "\n}", "+\n\ttwo", "+\n\ttwo"],
    ["s := `first", "\n}", " line\nsecond`", " line\nsecond`"],
    ["\t", "\n}", "\ta()\n\tb()", "a()\n\tb()"],
    ["func f() {\n\treturn ", "", "x\n}\nfunc g() {}", "x\n}"],
    ["return len(", ")\n}", "items)\n\tother()", "items"],
  ]) {
    for (let i = 0; i <= output.length; i++)
      assert.equal(
        replay({ left, right }, [output.slice(0, i), output.slice(i)], "adaptive"),
        expected,
        left,
      );
  }
});

test("Markdown discards a loop across chunks and closes the stream", async (t) => {
  const stats = new Metrics();
  let closed = false;
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (const text of [
              "preview --watch --host here --port 8000",
              " --no-watch --no-ho",
              "st --no-port ",
              "unexpected",
            ]) {
              controller.enqueue(
                new TextEncoder().encode(
                  "data: " + JSON.stringify({ choices: [{ text }] }) + "\n\n",
                ),
              );
            }
            controller.close();
          },
          cancel() {
            closed = true;
          },
        }),
      ),
  );
  const result = await generate(
    { base: "http://localhost/v1" },
    { model: "test", maxTokens: 128, temperature: 0, multiline: "auto" },
    "test",
    new AbortController().signal,
    { left: "```sh\ndocs ", right: "\n```" },
    "markdown",
    () => {},
    (event) => {
      if (event !== "first" && event !== "chunk") stats.stopped(event);
    },
  );
  assert.equal(result, "");
  assert.equal(closed, true);
  assert.match(dashboardHtml(stats, { tab: "Diagnostics" }), /Stop · repetition<\/dt><dd>1/);
});

test("Go filters a repeated next line at the cursor or after a typed prefix", () => {
  for (const mode of ["auto", "adaptive", "multiline", "singleLine"]) {
    for (const [left, right, raw] of [
      ["func f() {\n\t", "\n\n\tflush()\n}", "flush()\n}"],
      ["func f() {\n", " \r\n \t\r\n\tflush()  \r\n}", "    flush()\r\n}"],
      ["func f() {\n\t", "\n\tflush()\n}", "\n    flush()\n}"],
      ["func Bui", "\n\nfunc Build() int {\n\treturn 1\n}", "ld() int {\n\treturn 1\n}"],
      ["\tn :=", "\n\tn := len(data)\n", "len(data)"],
    ]) {
      for (const parts of [[raw], [...raw]]) {
        assert.equal(replay({ left, right }, parts, mode), "");
      }
    }
  }
});

test("Go suppresses a copied adjacent guard but keeps distinct continuations", () => {
  const block = "// Spare the final tile.\n\tif tiles == 1 {\n\t\tbreak\n\t}";
  for (const eol of ["\n", "\r\n"]) {
    const convert = (s) => s.replaceAll("\n", eol);
    const gap = {
      left: convert("func paint() {\n\tfor tiles > 0 {\n\t" + block + "\n\n\t"),
      right: convert("\n\t\tpaintTile()\n\t}\n}"),
    };
    for (const [raw, expected] of [
      [block, ""],
      ["\n\t" + block + "\n\n\t" + block, ""],
      [block + "\n\tmore()", ""],
      [block.replace("== 1", "== 2"), block.replace("== 1", "== 2")],
      [block.replace("break", "continue"), block.replace("break", "continue")],
      [block + " else {", block + " else {"],
      ["draw()", "draw()"],
      ["}", "}"],
    ]) {
      const output = convert(raw);
      for (let i = 0; i <= output.length; i++) {
        assert.equal(replay(gap, [output.slice(0, i), output.slice(i)]), expected);
      }
    }
    assert.equal(replay({ ...gap, left: gap.left + "draw()\n\t" }, [block]), block);
  }
});

test("Go keeps useful code and waits for the end of a matching line", () => {
  const gap = { left: "func f() int {\n\t", right: "\n\treturn size\n}" };
  assert.equal(processGo(gap, "return size").stop, false);
  assert.equal(processGo(gap, "return size\n").reason, "suffix");
  assert.equal(replay(gap, ["return size", "Hint"]), "return sizeHint");
  assert.equal(replay(gap, ["\n  return size", "Hint"]), "\n  return sizeHint");
  assert.equal(replay(gap, ["size++\n\treturn size\n}"]), "size++");
  const nested = "if ready {\n\t\treturn size\n\t}";
  assert.equal(replay(gap, [nested]), nested);
  const header = { left: "func Bu", right: "\n\treturn 1\n}" };
  assert.equal(replay(header, ["ild() int {\n\treturn 1\n}"]), "ild() int {");
});

test("Responses discards an echoed cursor marker split across deltas and keeps literal document markers", async (t) => {
  const { infillPrompt } = require("../out/infill");
  const gap = { left: "// <|insert_here|> is a literal example\n// ", right: "\n" };
  const prompt = infillPrompt("go", gap);
  assert.equal(prompt.marker, "<|insert_here_1|>");
  let chunks;
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        [
          ...chunks.map((delta) => ({ type: "response.output_text.delta", delta })),
          { type: "response.completed" },
        ]
          .map((event) => "data: " + JSON.stringify(event) + "\n\n")
          .join(""),
      ),
  );
  async function run(parts) {
    chunks = parts;
    return generate(
      { base: "http://localhost/v1" },
      { model: "test", maxTokens: 24, temperature: 0, multiline: "auto" },
      prompt,
      new AbortController().signal,
      gap,
      "go",
      () => {},
    );
  }
  assert.equal(await run(["prefix <|insert_", "here_1|>"]), "");
  assert.equal(await run(["the literal ", "<|insert_here|>"]), "the literal <|insert_here|>");
});

test("server-finished duplicates record the suppression reason only for the final edit", async (t) => {
  let chunks;
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        chunks.map((text) => "data: " + JSON.stringify({ choices: [{ text }] }) + "\n\n").join("") +
          "data: [DONE]\n\n",
      ),
  );
  for (const [left, right, parts, text, reason] of [
    ["\tflush()\n\t", "\n}", ["flush()"], "", "repetition"],
    ["\t", "\n\tflush()\n}", ["flush()"], "", "suffix"],
    ["\tflush()\n\t", "\n}", ["flush()", ".wait()"], "flush().wait()", "server"],
  ]) {
    chunks = parts;
    const events = [];
    assert.equal(
      await generate(
        { base: "http://localhost/v1" },
        { model: "test", maxTokens: 64, multiline: "auto", temperature: 0 },
        "test",
        new AbortController().signal,
        { left, right },
        "go",
        () => {},
        (event) => events.push(event),
      ),
      text,
    );
    assert.equal(events.at(-1), reason);
  }
});

test("a closing delimiter removed at EOF is filtered rather than counted as an empty response", async (t) => {
  let text;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ text, finish_reason: "stop" }] }),
  );
  for (const [raw, expected] of [
    [")", "filter"],
    ["   ", "server"],
    ["", "server"],
  ]) {
    text = raw;
    const events = [];
    const result = await generate(
      { base: "http://localhost/v1" },
      { model: "test", maxTokens: 32, temperature: 0, multiline: "auto" },
      "test",
      new AbortController().signal,
      { left: "return len(", right: ")" },
      "go",
      () => {},
      (event) => events.push(event),
    );
    assert.equal(result, "");
    assert.equal(events.at(-1), expected);
  }
});

test("a model cursor placeholder suppresses the unfinished body across chunk splits", () => {
  for (const [rule, raw] of [
    ["java", "if (enabled) {<|cursor|>\n}"],
    ["typescript", "constructor() {<|cursor|>\n}"],
  ]) {
    for (let i = 0; i <= raw.length; i++) {
      const append = completionStream({ left: "    ", right: "\n}" }, "auto", rule);
      append(raw.slice(0, i));
      assert.deepEqual(append(raw.slice(i)), { text: "", stop: true, reason: "marker" });
    }
  }
});
