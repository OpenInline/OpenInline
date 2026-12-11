// Emit insertions for the local grader. Keep stdout in a private temporary file.
const fs = require("node:fs");
const { endpoint, warmUp } = require("../../out/transport");
const { windowFor, promptFor } = require("../../out/fim");
const { generate } = require("../../out/generation");

async function main() {
  const [url, model] = process.argv.slice(2);
  if (!model) throw Error("Expected a loopback API base and model ID");
  const server = { base: endpoint(url) };
  const rows = JSON.parse(fs.readFileSync(0, "utf8"));
  await warmUp(server, model, AbortSignal.timeout(30000));
  for (const row of rows) {
    const gap = windowFor(row, "responsive");
    const prompt = promptFor(gap, "qwen", [], row.file);
    const signal = AbortSignal.timeout(3000);
    const start = performance.now();
    let text = "",
      error;
    try {
      text = await generate(
        server,
        { model, temperature: 0, maxTokens: 128, multiline: "auto" },
        prompt,
        signal,
        gap,
        "go",
        () => {},
      );
    } catch (e) {
      if (!signal.aborted) throw e;
      error = "timeout";
    }
    console.log(JSON.stringify({ id: row.id, text, ms: performance.now() - start, error }));
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
