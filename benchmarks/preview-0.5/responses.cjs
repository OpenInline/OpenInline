// Local benchmark. Rows contain insertions from public fixtures for offline grading.
const { goCases, markdownCases } = require("./fixtures.cjs");
const { complete, endpoint } = require("../../out/transport");
const { generate } = require("../../out/generation");
const { promptFor, windowFor } = require("../../out/fim");
const { infillPrompt } = require("../../out/infill");

function exampleInstructions(language, marker) {
  const example =
    language === "markdown"
      ? "Input: We meet on Fri" + marker + ".  Output: day"
      : "Input: value := coun" + marker + " + 1  Output: t";
  return (
    "Complete the " +
    language +
    " document at " +
    marker +
    ". Reply with the missing characters only, including any needed whitespace. Never quote or format your answer for chat. The text before and after the marker is already in the file. An empty insertion is allowed.\n" +
    example
  );
}

async function main() {
  const [url, model, mode, file] = process.argv.slice(2);
  if (!file || !["fim", "responses", "example"].includes(mode))
    throw Error(
      "Usage: node responses.cjs <loopback-base> <model> fim|responses|example <reconstructed-go.json>",
    );
  const server = { base: endpoint(url) };
  const cases = [...goCases(file), ...markdownCases()];
  const warm =
    mode === "fim"
      ? "// model warm-up"
      : infillPrompt("go", { left: "func add(a,b int) int { return a +", right: " }" });
  for await (const _ of complete(server, model, warm, AbortSignal.timeout(120000), {
    maxTokens: 16,
    temperature: 0,
  })) {
    /* drain warm-up */
  }
  for (const row of cases) {
    const gap = windowFor(row, "responsive");
    const prompt =
      mode === "fim" ? promptFor(gap, "qwen", [], row.file) : infillPrompt(row.lang, gap);
    if (mode === "example") {
      const marker = "<|insert_here|>";
      if (gap.left.includes(marker) || gap.right.includes(marker))
        throw Error("Fixture marker collision");
      prompt.instructions = exampleInstructions(row.lang, marker);
    }
    // Score cursor echoes as returned in the recorded diagnostic. The deployed
    // provider supplies prompt.marker so generation discards those suggestions.
    const measuredPrompt =
      typeof prompt === "string"
        ? prompt
        : { input: prompt.input, instructions: prompt.instructions };
    let text = "",
      first = null,
      reason = null,
      error = null;
    const start = performance.now();
    try {
      text = await generate(
        server,
        { model, temperature: 0, multiline: "auto", maxTokens: row.lang === "go" ? 128 : 24 },
        measuredPrompt,
        AbortSignal.timeout(10000),
        gap,
        row.lang,
        () => {},
        (event) => {
          if (event === "first") first = performance.now() - start;
          else if (event !== "chunk") reason = event;
        },
      );
    } catch (e) {
      error = e.status || e.name;
    }
    console.log(
      JSON.stringify({
        id: row.id,
        lang: row.lang,
        model,
        text,
        first,
        ms: performance.now() - start,
        reason,
        error,
      }),
    );
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
