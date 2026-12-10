const { endpoint, warmUp, complete } = require("../../out/transport");
const { promptFor, windowFor } = require("../../out/fim");
const { processCompletion } = require("../../out/completion");
const { markdown, finish, narrow } = require("./rules.cjs");
const all = [
  ...require("./cases.json"),
  ...require("./passages.json"),
  ...require("./holdout.json"),
];
async function main() {
  const [url, model, ...arms] = process.argv.slice(2);
  if (
    !model ||
    !arms.length ||
    arms.some((a) => !/^(auto|line|md|stop|narrow|markdown)(12|24|128)$/.test(a))
  )
    throw Error("Expected a loopback API base, model and test arms");
  const server = { base: endpoint(url), key: process.env.OPENINLINE_BENCH_KEY };
  await warmUp(server, model, AbortSignal.timeout(30000));
  for (const arm of arms) {
    const maxTokens = Number(arm.match(/\d+/)[0]);
    for (const { id, source } of all) {
      const [left, right] = source.split("<gap>"),
        gap = windowFor({ left, right }, "responsive");
      const prompt = promptFor(gap, "qwen", [], "draft.md");
      let raw = "",
        text = "",
        reason = "",
        error;
      const start = performance.now();
      try {
        for await (const part of complete(server, model, prompt, AbortSignal.timeout(1500), {
          maxTokens,
          temperature: 0,
        })) {
          raw += part;
          const r = /^(md|stop|narrow)/.test(arm)
            ? markdown(gap, raw, arm.startsWith("md"))
            : processCompletion(
                gap,
                raw,
                arm.startsWith("line") ? "singleLine" : "auto",
                arm.startsWith("markdown") ? "markdown" : "generic",
              );
          text = r.text;
          if (r.stop) {
            reason = r.reason;
            break;
          }
        }
        if (/^(md|stop|narrow)/.test(arm)) {
          const r = arm.startsWith("narrow")
            ? narrow(gap, raw)
            : finish(gap, raw, arm.startsWith("md"));
          text = r.text;
          reason = r.reason;
        }
      } catch (e) {
        error = e.name;
        text = "";
        process.exitCode = 1;
      }
      console.log(
        JSON.stringify({
          arm,
          id,
          ms: +(performance.now() - start).toFixed(2),
          text,
          reason,
          error,
        }),
      );
    }
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
