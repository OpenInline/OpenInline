// Replay only the established comparison IDs. Drain each stream for its usage receipt.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { readKey } = require("./key.cjs");
const { windowFor } = require("../../out/fim");
const { infillPrompt } = require("../../out/infill");
const { processCompletion } = require("../../out/completion");

function cases(file) {
  const go = new Map(JSON.parse(fs.readFileSync(file)).map((r) => [r.id, r]));
  const manifest = require("../heldout/behavior/correctness-v1.json");
  const selected = manifest.map(({ id, gap_sha256 }) => {
    const row = go.get(id);
    const hash = createHash("sha256")
      .update(JSON.stringify([row.left, row.answer, row.right]))
      .digest("hex");
    if (hash !== gap_sha256) throw Error("Unexpected Go fixture " + id);
    return { language: "go", id, gap: windowFor(row, "responsive") };
  });
  const table = fs.readFileSync(path.join(__dirname, "../markdown/model-comparison.tsv"), "utf8");
  const ids = new Set(
    table
      .trimEnd()
      .split("\n")
      .slice(1)
      .map((line) => line.split("\t")[1]),
  );
  const md = ["cases", "passages", "holdout"]
    .flatMap((f) => require("../markdown/" + f + ".json"))
    .filter((r) => ids.has(r.id))
    .map(({ id, source }) => {
      const [left, right] = source.split("<gap>");
      return { language: "markdown", id, gap: windowFor({ left, right }, "responsive") };
    });
  if (
    selected.length !== 107 ||
    new Set(selected.map((r) => r.id)).size !== 107 ||
    ids.size !== 60 ||
    md.length !== 60
  )
    throw Error("Unexpected comparison cohort");
  return [...selected, ...md];
}

async function trial({ language, id, gap }, model, key) {
  const start = performance.now();
  const clock = () => Math.round(performance.now() - start);
  const { instructions, input } = infillPrompt(language, gap);
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      instructions,
      input,
      stream: true,
      store: false,
      service_tier: "default",
      reasoning: { effort: "none" },
      max_output_tokens: language === "go" ? 128 : 24,
    }),
  });
  if (!res.ok) throw Error("HTTP " + res.status);
  let refused = false;
  let first = null,
    ready = null,
    raw = "",
    text = "",
    pending = "";
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    let end;
    while ((end = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, end).trimEnd();
      pending = pending.slice(end + 1);
      if (!line.startsWith("data:")) continue;
      const e = JSON.parse(line.slice(5));
      if (e.type === "response.output_text.delta" && e.delta && ready === null) {
        first ??= clock();
        raw += e.delta.slice(0, 4097 - raw.length);
        const completion = processCompletion(gap, raw, "auto", language);
        text = completion.text;
        if (completion.stop) ready = clock();
      }
      if (e.type === "response.refusal.delta") refused = true;
      if (e.type === "response.failed" || e.type === "error") throw Error("Unsuccessful stream");
      if (e.type === "response.completed" || e.type === "response.incomplete") {
        if (
          e.type === "response.incomplete" &&
          e.response.incomplete_details?.reason !== "max_output_tokens"
        )
          throw Error("Incomplete response");
        const elapsed = clock();
        return {
          language,
          id,
          model,
          text: refused ? "" : text,
          ...(refused ? { error: "Refusal" } : {}),
          first,
          ready: ready ?? elapsed,
          elapsed,
          tier: e.response.service_tier,
          usage: e.response.usage,
        };
      }
    }
  }
  throw Error("Missing terminal usage event");
}

async function main() {
  const [file, out] = process.argv.slice(2);
  if (!file || !out || process.argv.length !== 4)
    throw Error("Expected reconstructed Go JSON and results JSONL path");
  const rows = cases(file),
    key = readKey();
  const done = new Set(
    (fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "")
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        const r = JSON.parse(l);
        return [r.language, r.id, r.model].join("/");
      }),
  );
  for (const [i, row] of rows.entries()) {
    const models = ["gpt-6-luna", "gpt-6.1-terra"];
    if (i % 2) models.reverse();
    for (const model of models) {
      if (done.has([row.language, row.id, model].join("/"))) continue;
      let result;
      try {
        result = await trial(row, model, key);
      } catch (e) {
        const recoverable = [
          "HTTP 400",
          "Unsuccessful stream",
          "Incomplete response",
          "Missing terminal usage event",
        ];
        if (!recoverable.includes(e.message) && !["TimeoutError", "SyntaxError"].includes(e.name))
          throw Error(
            model + " " + row.id + " " + (e.message.startsWith("HTTP ") ? e.message : e.name),
          );
        result = {
          language: row.language,
          id: row.id,
          model,
          error: recoverable.includes(e.message) ? e.message : e.name,
        };
      }
      fs.appendFileSync(out, JSON.stringify(result) + "\n", { mode: 0o600 });
    }
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
