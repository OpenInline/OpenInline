const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, mkdir, writeFile, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { windowFor, promptFor, boundary, finish, validateTemplate } = require("../out/fim");
const { Metrics } = require("../out/metrics");
const { endpoint, complete, warmUp, models } = require("../out/transport");
const { Session } = require("../out/session");
const { parsePower, linuxPower } = require("../out/power");

test("independent context overrides, zero default and safe Unicode cuts", () => {
  const gap = { left: "x".repeat(5300), right: "z".repeat(6000) };
  assert.equal(windowFor(gap, "responsive", 0, 11).left.length, 4096);
  assert.equal(windowFor(gap, "compact", 9, 0).right.length, 512);
  assert.deepEqual(windowFor({ left: "😀x", right: "y😀" }, "balanced", 2, 2), {
    left: "x",
    right: "y",
  });
});
test("custom markers expand once, respect suffix order and omit unrequested context", () => {
  const gap = { left: "{{suffix}} $&", right: "}" },
    snippets = [{ name: "x.go", text: "a\nb" }];
  const p = (t) => promptFor(gap, "custom", snippets, "x.go", t);
  assert.equal(p("S{{suffix}}P{{prefix}}"), "S}\nP{{suffix}} $&");
  assert.equal(p("{{context}}{{prefix}}{{suffix}}"), "// a\n// b\n{{suffix}} $&}\n");
  for (const s of [
    "",
    "{{prefix}}",
    "{{prefix}}{{suffix}}{{suffix}}",
    "{{prefix}}{{suffix}}{{bad}}",
    "{{prefix}}{{suffix}}{{context}}{{context}}",
    "x".repeat(4096) + "{{prefix}}{{suffix}}",
  ])
    assert.throws(() => validateTemplate(s));
});
test("line limits, Go block stops and mandatory guards", () => {
  const g = { left: "func f(){", right: "" };
  assert.equal(finish(g, "x\r\ny", "singleLine"), "x");
  assert.equal(finish(g, "x\r\ny", "multiline"), "x\ny");
  assert.equal(boundary(g, "x\n", "singleLine"), true);
  assert.equal(boundary(g, "x\n}", "auto"), true);
  assert.equal(boundary(g, "x\n}", "multiline"), false);
  for (const mode of ["multiline", "singleLine", "auto"])
    assert.ok(boundary(g, "<|endoftext|>", mode));
});
test("cache off cancels immediately and never retains a settled job", async () => {
  const s = new Session(),
    snap = { scope: "a", left: "a", right: "b" },
    token = new AbortController();
  let signal;
  const pending = s.suggest(
    snap,
    token.signal,
    async (sig) => {
      signal = sig;
      return new Promise(() => {});
    },
    undefined,
    false,
  );
  token.abort();
  assert.equal(await pending, "");
  assert.ok(signal.aborted);
  let requests = 0;
  for (const reuse of [false, false, true, true])
    await s.suggest(
      snap,
      new AbortController().signal,
      async () => {
        requests++;
        return "z";
      },
      undefined,
      reuse,
    );
  assert.equal(requests, 3);
  s.clear();
});
test("remote access requires explicit HTTPS permission for every request", async (t) => {
  for (const url of [
    "http://lan/v1",
    "https://user@lan/v1",
    "https://host/v1?",
    "https://host/#x",
    "file:///tmp",
  ])
    assert.throws(() => endpoint(url, true));
  const base = "https://test.invalid/v1";
  assert.throws(() => endpoint(base));
  assert.throws(() => endpoint(base, "true"));
  const seen = [];
  t.mock.method(global, "fetch", async (url, options) => {
    seen.push({ url, options });
    return new Response(options.body ? '{"choices":[{"text":"x"}]}' : '{"data":[{"id":"ok"}]}');
  });
  const signal = new AbortController().signal;
  await assert.rejects(models({ base, key: "fixture" }, signal));
  assert.equal(seen.length, 0);
  const server = { base, allowRemote: true, key: "fixture" };
  assert.deepEqual(await models(server, signal), ["ok"]);
  await warmUp(server, "ok", signal);
  assert.deepEqual(
    await Array.fromAsync(
      complete(server, "ok", "code", signal, { temperature: 0, maxTokens: 22 }),
    ),
    ["x"],
  );
  assert.equal(seen.length, 3);
  assert.equal(seen[0].url, base + "/models");
  assert.equal(seen[1].url, base + "/completions");
  for (const { options } of seen) {
    assert.equal(options.headers.get("authorization"), "Bearer fixture");
    assert.equal(options.redirect, "error");
  }
  assert.deepEqual(JSON.parse(seen[1].options.body), {
    prompt: "// OpenInline warm-up",
    model: "ok",
    stream: true,
    max_tokens: 1,
    temperature: 0,
  });
  assert.equal(JSON.parse(seen[2].options.body).max_tokens, 22);
  assert.equal(JSON.parse(seen[2].options.body).temperature, 0);
});
test("rolling nearest-rank percentiles expire old samples and never render disabled data", () => {
  const m = new Metrics();
  assert.equal(m.percentile(0.5), undefined);
  for (let i = 1; i <= 110; i++) m.offer(i);
  assert.equal(m.percentile(0.5), 60);
  assert.equal(m.percentile(0.95), 105);
  m.accepted = 55;
  m.calls = 200;
  m.cancelled = 20;
  m.cache = 8;
  assert.match(m.html(true), /50.0%/);
  assert.match(m.html(true), /10.0%/);
  assert.match(m.html(true), /Cache hits<\/dt><dd>8/);
  assert.doesNotMatch(m.html(false), /105.0 ms|Cache hits/);
  assert.doesNotMatch(m.html(true), /<script|https?:/);
});
test("native power output and Linux system versus peripheral batteries", async (t) => {
  assert.equal(parsePower("darwin", "Now drawing from 'Battery Power'\n"), "battery");
  assert.equal(parsePower("darwin", "Now drawing from 'AC Power'"), "ac");
  assert.equal(parsePower("win32", "Offline\r\n"), "battery");
  assert.equal(parsePower("win32", "Online"), "ac");
  assert.equal(parsePower("win32", "Unknown"), "unknown");
  const root = await mkdtemp(join(tmpdir(), "openinline-power-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal(await linuxPower(root), "ac");
  const bat = join(root, "BAT0");
  await mkdir(bat);
  await writeFile(join(bat, "type"), "Battery\n");
  for (const [status, expected] of [
    ["Discharging", "battery"],
    ["Full", "ac"],
    ["Charging", "ac"],
    ["Unknown", "unknown"],
  ]) {
    await writeFile(join(bat, "status"), status);
    assert.equal(await linuxPower(root), expected);
  }
  await writeFile(join(bat, "scope"), "Device");
  assert.equal(await linuxPower(root), "ac");
});
