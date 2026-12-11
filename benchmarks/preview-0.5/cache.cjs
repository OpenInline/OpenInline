const { goCases } = require("./fixtures.cjs");
const { windowFor, promptFor } = require("../../out/fim");
const { endpoint, complete, warmUp } = require("../../out/transport");

async function main() {
  const [url, model, mode, file] = process.argv.slice(2);
  if (!file || !["rolling", "anchored"].includes(mode))
    throw Error(
      "Usage: node cache.cjs <loopback-base> <model> rolling|anchored <reconstructed-go.json>",
    );
  const rows = goCases(file, true)
    .filter(
      (r) =>
        r.left.length > 5000 &&
        r.answer.trim().length >= 10 &&
        !r.answer.trim().slice(0, 10).includes("\n"),
    )
    .filter((_, i) => i % 3 === 0)
    .slice(0, 32);
  const server = { base: endpoint(url) };
  await warmUp(server, model, AbortSignal.timeout(30000));
  for (const row of rows) {
    for (const step of [0, 1, 3, 5, 8]) {
      const left = row.left + row.answer.slice(0, step);
      const gap = windowFor({ left, right: row.right }, "responsive");
      if (mode === "anchored" && gap.left.length < left.length) {
        const skip = (128 - ((left.length - gap.left.length) % 128)) % 128;
        gap.left = gap.left.slice(skip).replace(/^[\uDC00-\uDFFF]/, "");
      }
      const prompt = promptFor(gap, "qwen", [], row.file);
      const start = performance.now();
      let first = null,
        usage;
      for await (const delta of complete(
        server,
        model,
        prompt,
        AbortSignal.timeout(30000),
        { temperature: 0, maxTokens: 4 },
        (receipt) => {
          if (receipt) usage = receipt;
        },
      )) {
        if (delta) first ??= performance.now() - start;
      }
      console.log(
        JSON.stringify({
          id: row.id,
          step,
          first,
          ms: performance.now() - start,
          cached: usage?.prompt_tokens_details?.cached_tokens,
          input: usage?.prompt_tokens,
        }),
      );
    }
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
