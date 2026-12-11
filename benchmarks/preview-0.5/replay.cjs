// Run from the repository root. Pipe output outside the checkout for behavioral grading.
const { goCases } = require("./fixtures.cjs");
const { endpoint, warmUp } = require("../../out/transport");
const { generate } = require("../../out/generation");
const { promptFor, windowFor } = require("../../out/fim");

function languageCases(confirmation) {
  const sets = confirmation ? ["expanded", "holdout", "validation"] : ["expanded", "holdout"];
  const rows = [];
  for (const [name, lang, ext] of [
    ["python", "python", "py"],
    ["typescript", "typescript", "ts"],
    ["nodejs", "javascript", "js"],
    ["java", "java", "java"],
  ]) {
    for (const group of ["base", ...sets]) {
      const source = group === "base" ? name : group;
      for (const row of require("../languages/" + source + ".json")) {
        if (group !== "base" && row.lang !== name) continue;
        const [left, right] = row.source.split("<gap>");
        rows.push({ id: [name, group, row.id].join("/"), lang, left, right, file: "Demo." + ext });
      }
    }
  }
  return rows;
}

function input(row, arm) {
  const gap = windowFor(
    row,
    arm === "compact" ? "compact" : "responsive",
    arm === "narrowPrefix" ? 2048 : 0,
    arm === "narrowSuffix" ? 384 : 0,
  );
  if (gap.left.length < row.left.length) {
    if (arm === "anchored") {
      const skip = (128 - ((row.left.length - gap.left.length) % 128)) % 128;
      gap.left = gap.left.slice(skip).replace(/^[\uDC00-\uDFFF]/, "");
    }
    if (arm === "aligned") {
      const end = gap.left.indexOf("\n");
      if (end >= 0 && end < 256) gap.left = gap.left.slice(end + 1);
    }
  }
  if (arm === "aligned" && gap.right.length < row.right.length) {
    const end = gap.right.lastIndexOf("\n");
    if (end > gap.right.length - 256) gap.right = gap.right.slice(0, end + 1);
  }
  let prompt = promptFor(gap, "qwen", [], row.file);
  if (arm === "verbatim" && gap.right && gap.right.length < 1024)
    prompt = prompt.replace(/\n<\|fim_middle\|>$/, "<|fim_middle|>");
  if (arm === "filename") prompt = "<|file_sep|>" + row.file + "\n" + prompt;
  if (arm === "infillFilename")
    prompt = prompt.replace("<|fim_prefix|>", "<|fim_prefix|><|file_sep|>" + row.file + "\n");
  return { gap, prompt };
}

function armsFor(suite, language) {
  if (suite === "server") return ["baseline"];
  if (suite === "confirm") {
    if (language === "go")
      return ["baseline", "aligned", "anchored", "adaptive", "narrowSuffix", "narrowPrefix"];
    return ["baseline", "infillFilename"];
  }
  const arms = ["baseline", "compact", "verbatim", "cap32"];
  if (language !== "go") arms.push("filename");
  return arms;
}

async function main() {
  const [url, model, suite, cohort, file] = process.argv.slice(2);
  if (
    !file ||
    !["explore", "confirm", "server"].includes(suite) ||
    !["107", "512"].includes(cohort)
  )
    throw Error(
      "Usage: node replay.cjs <loopback-base> <model> explore|confirm|server 107|512 <reconstructed-go.json>",
    );
  const server = { base: endpoint(url) };
  let languages = languageCases(suite !== "explore");
  if (suite === "server") languages = languages.filter((row) => row.id.includes("/validation/"));
  const rows = [...languages, ...goCases(file, cohort === "512")];
  await warmUp(server, model, AbortSignal.timeout(30000));
  for (const [i, row] of rows.entries()) {
    const arms = armsFor(suite, row.lang);
    for (let offset = 0; offset < arms.length; offset++) {
      const arm = arms[(i + offset) % arms.length],
        { gap, prompt } = input(row, arm);
      const options = {
        model,
        maxTokens: arm === "cap32" ? 32 : 128,
        temperature: 0,
        multiline: arm === "adaptive" ? "adaptive" : "auto",
      };
      let first = null,
        reason = null;
      const start = performance.now();
      const text = await generate(
        server,
        options,
        prompt,
        AbortSignal.timeout(15000),
        gap,
        row.lang,
        () => {},
        (event) => {
          if (event === "first") first = performance.now() - start;
          else if (event !== "chunk") reason = event;
        },
      );
      console.log(
        JSON.stringify({
          id: row.id,
          lang: row.lang,
          arm,
          text,
          ms: performance.now() - start,
          first,
          reason,
          promptChars: prompt.length,
        }),
      );
    }
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
