// Compare rules on the same synthetic model stream. Never execute suggestions.
const { endpoint, complete, warmUp } = require("../../out/transport");
const { windowFor, promptFor } = require("../../out/fim");
const { completionStream } = require("../../out/completion");
const { casesFor } = require("./cases.cjs");
const { performance } = require("node:perf_hooks");

async function run() {
  const [base, model, ...flags] = process.argv.slice(2);
  const sets = { "--extra": "holdout", "--expanded": "expanded", "--validation": "validation" };
  const selections = flags.filter((flag) => flag !== "--compare");
  if (
    !model ||
    selections.length > 1 ||
    selections.some((flag) => flag !== "--java" && !Object.hasOwn(sets, flag))
  )
    throw Error(
      "Usage: node benchmarks/languages/run.cjs <loopback-api-base> <model> [--compare] [--extra | --expanded | --validation | --java]",
    );
  const server = { base: endpoint(base), key: process.env.OPENINLINE_BENCH_KEY };
  await warmUp(server, model, AbortSignal.timeout(30000));
  const compare = flags.includes("--compare");
  const javaOnly = selections[0] === "--java";
  const languages = javaOnly
    ? { java: "java" }
    : { typescript: "ts", nodejs: "js", python: "py", java: "java" };
  const selected = sets[selections[0]];
  for (const [language, ext] of Object.entries(languages)) {
    const cases = javaOnly
      ? casesFor(language)
      : selected
        ? require("./" + selected + ".json").filter((c) => c.lang === language)
        : require("./" + language + ".json");
    for (const { id, source, answer } of cases) {
      const [left, right] = source.split("<gap>");
      const gap = windowFor({ left, right }, "responsive");
      const prompt = promptFor(gap, "qwen", [], "Demo." + ext);
      const rules = { language: language === "nodejs" ? "javascript" : language };
      if (compare) Object.assign(rules, { generic: "generic", go: "go" });
      const streams = Object.entries(rules).map(([name, rule]) => [
        name,
        completionStream(gap, "auto", rule),
      ]);
      const results = {};
      let firstMs = null;
      const start = performance.now();
      try {
        const options = javaOnly ? { maxTokens: 128, temperature: 0 } : undefined;
        for await (const part of complete(
          server,
          model,
          prompt,
          AbortSignal.timeout(javaOnly ? 3000 : 1500),
          options,
        )) {
          firstMs ??= Math.round(performance.now() - start);
          for (const [name, append] of streams) {
            if (results[name]?.stop) continue;
            const { text, stop } = append(part);
            results[name] = { insert: text, exact: text === answer, stop };
          }
          if (Object.values(results).every((r) => r.stop)) break;
        }
        const ms = Math.round(performance.now() - start);
        for (const key of Object.keys(rules)) {
          results[key] ??= { insert: "", exact: false };
          delete results[key].stop;
        }
        console.log(
          JSON.stringify({
            language,
            id,
            ms,
            ...(javaOnly ? { model, firstMs } : {}),
            ...(compare ? { results } : results.language),
          }),
        );
      } catch (error) {
        process.exitCode = 1;
        console.log(JSON.stringify({ language, id, error: error.status || error.name }));
      }
    }
  }
}
run().catch((e) => {
  console.error(
    e.name,
    e.message.startsWith("Usage:") ? e.message : "Check endpoint, key and model.",
  );
  process.exitCode = 1;
});
