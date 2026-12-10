// Use the extension's FIM code without changing the languages registered in VS Code.
const { endpoint, complete, warmUp } = require("../../out/transport");
const { windowFor, promptFor, finish, boundary } = require("../../out/fim");
const { performance } = require("node:perf_hooks");

async function run() {
  const model = process.argv[3];
  if (!model) throw Error("Usage: node benchmarks/languages/run.cjs <loopback-api-base> <model>");
  const server = { base: endpoint(process.argv[2]), key: process.env.OPENINLINE_BENCH_KEY };
  await warmUp(server, model, AbortSignal.timeout(30000));
  let failed = false;
  for (const [language, ext] of Object.entries({
    typescript: "ts",
    nodejs: "js",
    python: "py",
    java: "java",
  })) {
    const cases = require("./" + language + ".json");
    for (const { id, source, answer } of cases) {
      const [left, right] = source.split("<gap>");
      const gap = windowFor({ left, right }, "responsive");
      const prompt = promptFor(gap, "qwen", [], "Demo." + ext);
      const start = performance.now();
      let raw = "";
      try {
        for await (const part of complete(server, model, prompt, AbortSignal.timeout(1500))) {
          raw += part.slice(0, 4097 - raw.length);
          if (boundary(gap, raw)) break;
        }
        const insert = finish(gap, raw);
        console.log(
          JSON.stringify({
            language,
            id,
            ms: Math.round(performance.now() - start),
            insert,
            exact: insert === answer,
          }),
        );
      } catch (error) {
        failed = true;
        console.log(JSON.stringify({ language, id, error: error.status || error.name }));
      }
    }
  }
  if (failed) process.exitCode = 1;
}
run().catch((e) => {
  console.error(e.name, process.argv[3] ? "Check endpoint, key and model." : e.message);
  process.exitCode = 1;
});
