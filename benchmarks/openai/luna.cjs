// Standalone cloud benchmark. Only the responsive prefix and suffix leave the machine.
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const { windowFor } = require("../../out/fim");
const { completionStream } = require("../../out/completion");
const { infillPrompt } = require("../../out/infill");
const frozen = require("../heldout/behavior/correctness-v1.json");
const markdown = [
  ...require("../markdown/cases.json"),
  ...require("../markdown/passages.json"),
  ...require("../markdown/holdout.json"),
];

const pilotGo = [2, 59, 164, 254, 343, 425];
const pilotMarkdown = ["d01", "n09", "r17", "d25", "h09", "h25"];

const { readKey } = require("./key.cjs");

async function trial(language, row, key, model) {
  const gap = windowFor(row, "responsive");
  const start = performance.now();
  const { instructions, input, marker } = infillPrompt(language, gap);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      store: false,
      reasoning: { effort: "none" },
      instructions,
      input,
      max_output_tokens: language === "go" ? 128 : 24,
    }),
  });
  if (!response.ok) {
    // Never print a response body, request header or credential on failure.
    const detail = await response.json().catch(() => ({}));
    const code = detail.error?.code;
    const message = String(detail.error?.message || "");
    const known = [
      "insufficient_quota",
      "billing_not_active",
      "billing_hard_limit_reached",
      "usage_limit_reached",
      "rate_limit_exceeded_error",
      "rate_limit_exceeded",
      "model_not_found",
      "invalid_api_key",
      "invalid_prompt",
      "content_filter",
      "context_length_exceeded",
      "unsupported_value",
      "invalid_request_error",
    ];
    const category = known.includes(code)
      ? code
      : /quota|billing|balance|credits|spend limit/i.test(message)
        ? "quota or billing limit"
        : /rate limit|requests per min|tokens per min/i.test(message)
          ? "rate limit"
          : "unclassified";
    const delay = response.headers.get("retry-after");
    throw Error(
      "HTTP " +
        response.status +
        " (" +
        category +
        ")" +
        (delay && /^\d{1,6}$/.test(delay) ? "; retry after " + delay + "s" : ""),
    );
  }
  const result = await response.json();
  if (
    result.status !== "completed" &&
    !(result.status === "incomplete" && result.incomplete_details?.reason === "max_output_tokens")
  )
    throw Error("Unexpected Responses API status");
  const raw = result.output
    .flatMap((item) => item.content || [])
    .filter((part) => part.type === "output_text")
    .map((part) => part.text)
    .join("");
  const append = completionStream(gap, "auto", language, marker);
  const { text } = append(raw);
  return {
    language,
    id: row.id,
    model: result.model,
    text,
    ms: Math.round(performance.now() - start),
    status: result.status,
    inputTokens: result.usage.input_tokens,
    outputTokens: result.usage.output_tokens,
  };
}

async function main() {
  const [mode, file, model = "gpt-6-luna"] = process.argv.slice(2);
  if (
    !["pilot", "full"].includes(mode) ||
    !file ||
    process.argv.length > 5 ||
    !["gpt-6-luna", "gpt-6.1-terra"].includes(model)
  )
    throw Error(
      "Usage: node benchmarks/openai/luna.cjs pilot|full reconstructed-go.json [gpt-6-luna|gpt-6.1-terra]",
    );
  const go = JSON.parse(fs.readFileSync(file, "utf8"));
  if (
    go.length !== 512 ||
    !go.every((row, i) => row.id === i) ||
    !pilotGo.every((id) => frozen.some((row) => row.id === id))
  )
    throw Error("Expected the ordered 512 Go benchmark fixtures");
  // These cases will leave the machine. Reject accidental use of a private corpus.
  const digest = createHash("sha256");
  for (const { id, left, right } of go) digest.update(JSON.stringify([id, left, right]) + "\n");
  if (digest.digest("hex") !== "fe1d3aa3bf1025b76dd1a5fdfce5a3b2f5a7e7928901e83eee3c2c76c5106327")
    throw Error("Go context differs from the pinned public corpus");
  const cases = markdown.map(({ id, source }) => {
    const [left, right] = source.split("<gap>");
    return { id, left, right };
  });
  const key = readKey();
  let previousSucceeded = false;
  for (const [language, rows, ids] of [
    ["go", go, pilotGo],
    ["markdown", cases, pilotMarkdown],
  ]) {
    for (const row of rows) {
      if (mode === "pilot" && !ids.includes(row.id)) continue;
      try {
        console.log(JSON.stringify(await trial(language, row, key, model)));
        previousSucceeded = true;
      } catch (error) {
        if (!previousSucceeded || !error.message.startsWith("HTTP 400 "))
          throw Error(language + " " + row.id + ": " + error.message);
        console.log(JSON.stringify({ language, id: row.id, model, error: error.message }));
        previousSucceeded = false;
        process.exitCode = 1;
      }
    }
  }
}

module.exports = { trial };

if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
