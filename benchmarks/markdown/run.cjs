// Headless replay using the same prompt, generation and stop logic as the editor.
const assert = require("node:assert/strict");
const { endpoint, warmUp } = require("../../out/transport");
const { windowFor, promptFor } = require("../../out/fim");
const { runRequest } = require("../../out/generation");
const cases = [...require("./cases.json"), ...require("./passages.json")];

async function main() {
  const [url, model, mode = "auto"] = process.argv.slice(2);
  assert(
    model && ["auto", "singleLine"].includes(mode),
    "Expected loopback URL, model ID and optional auto or singleLine",
  );
  const server = { base: endpoint(url), key: process.env.OPENINLINE_BENCH_KEY };
  // Reproduce the generic 0.2.0 baseline even after Markdown gained dedicated rules.
  const rules = "generic";
  const options = { model, multiline: mode, maxTokens: 128, temperature: 0.1, timeoutMs: 1500 };
  await warmUp(server, model, AbortSignal.timeout(30000));
  for (const { id, source, answer } of cases) {
    const [left, right] = source.split("<gap>");
    const gap = windowFor({ left, right }, "responsive");
    const prompt = promptFor(gap, "qwen", [], "draft.md");
    const start = performance.now();
    let insert = "",
      error;
    try {
      insert = await runRequest(
        server,
        options,
        prompt,
        new AbortController().signal,
        gap,
        rules,
        () => {},
      );
    } catch (e) {
      error = e.name;
      process.exitCode = 1;
    }
    const ms = +(performance.now() - start).toFixed(2);
    console.log(JSON.stringify({ id, mode, insert, ms, exact: insert === answer, error }));
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
