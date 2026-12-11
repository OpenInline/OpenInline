// Replay only the established comparison IDs. Drain each stream for its usage receipt.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { readKey } = require("./key.cjs");
const { windowFor } = require("../../out/fim");
const { infillPrompt } = require("../../out/infill");
const { completionStream } = require("../../out/completion");

function cases(file) {
  const go = new Map(JSON.parse(fs.readFileSync(file)).map((r) => [r.id, r]));
  const manifest = require("../heldout/behavior/correctness-v1.json");
  const selected = manifest.map(({ id, gap_sha256 }) => {
    const row = go.get(id);
    if (!row) throw Error("Missing Go fixture " + id);
    const hash = createHash("sha256")
      .update(JSON.stringify([row.left, row.answer, row.right]))
      .digest("hex");
    if (hash !== gap_sha256) throw Error("Unexpected Go fixture " + id);
    return { language: "go", id, revision: hash, gap: windowFor(row, "responsive") };
  });
  const table = fs.readFileSync(path.join(__dirname, "../markdown/model-comparison.tsv"), "utf8");
  const ids = new Set(
    table
      .trimEnd()
      .split("\n")
      .slice(1)
      .map((line) => line.split("\t")[1]),
  );
  const markdown = ["cases", "passages", "holdout"]
    .flatMap((f) => require("../markdown/" + f + ".json"))
    .filter((r) => ids.has(r.id))
    .map(({ id, source }) => {
      const [left, right] = source.split("<gap>");
      const revision = createHash("sha256").update(source).digest("hex");
      return { language: "markdown", id, revision, gap: windowFor({ left, right }, "responsive") };
    });
  if (
    selected.length !== 107 ||
    new Set(selected.map((r) => r.id)).size !== 107 ||
    ids.size !== 60 ||
    markdown.length !== 60 ||
    new Set(markdown.map((r) => r.id)).size !== 60
  ) {
    throw Error("Unexpected comparison cohort");
  }
  return [...selected, ...markdown];
}

const url = "https://api.openai.com/v1/responses";
const timeoutMs = 30000;
const mode = "auto";

// The same prompt and deltas can yield different insertions after a change
// to local filtering. Never resume a run with a different compiled processor.
function processorRevision() {
  const hash = createHash("sha256");
  for (const name of ["completion", "fim", "adjacent", "markdown", "output"]) {
    hash.update(fs.readFileSync(require.resolve("../../out/" + name)));
  }
  return hash.digest("hex");
}

// Hash the entire sweep before opening the key file. Even a change to a
// fixture we haven't reached yet makes this a different comparison.
function plan(rows, drain = true, processor = processorRevision()) {
  const requests = [];
  for (const [i, row] of rows.entries()) {
    const { instructions, input, marker } = infillPrompt(row.language, row.gap);
    const models = ["gpt-6-luna", "gpt-6.1-terra"];
    if (i % 2) models.reverse();

    for (const model of models) {
      const body = {
        model,
        instructions,
        input,
        stream: true,
        store: false,
        service_tier: "default",
        reasoning: { effort: "none" },
        max_output_tokens: row.language === "go" ? 128 : 24,
      };
      requests.push({ ...row, model, marker, body, drain });
    }
  }

  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ url, timeoutMs, mode, processor, requests }))
    .digest("hex");
  return { requests, fingerprint };
}

function pair({ language, id, model }) {
  return JSON.stringify([language, id, model]);
}

function resume(previous, { requests, fingerprint }) {
  const expected = new Set(requests.map(pair));
  const done = new Set();
  if (previous && !previous.endsWith("\n")) throw Error("Incomplete results file");
  for (const line of previous.split("\n")) {
    if (!line) continue;
    const result = JSON.parse(line);
    if (result?.fingerprint !== fingerprint) {
      throw Error("Results fingerprint mismatch. Use a fresh results file.");
    }
    if (typeof result.text !== "string" && !result.error) {
      throw Error("Missing completion or error in results file");
    }

    const key = pair(result);
    if (!expected.has(key) || done.has(key)) throw Error("Unexpected or duplicate result");
    done.add(key);
  }
  return done;
}

async function trial({ language, id, gap, model, marker, body, drain }, key) {
  const start = performance.now();
  const clock = () => Math.round(performance.now() - start);
  const append = completionStream(gap, mode, language, marker);
  const res = await fetch(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Error("HTTP " + res.status);

  let refused = false;
  let first = null;
  let ready = null;
  let text = "";
  let pending = "";

  function finish(response) {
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
      tier: response?.service_tier,
      usage: response?.usage,
      ...(drain && !response?.usage ? { receiptError: "Missing usage" } : {}),
    };
  }

  try {
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      pending += chunk;
      let end;
      while ((end = pending.indexOf("\n")) >= 0) {
        const line = pending.slice(0, end).trimEnd();
        pending = pending.slice(end + 1);
        if (!line.startsWith("data:")) continue;
        const event = JSON.parse(line.slice(5));
        if (typeof event?.type !== "string") throw Error("Unsuccessful stream");

        if (event.type === "response.output_text.delta" && ready === null && !refused) {
          if (typeof event.delta !== "string") throw Error("Unsuccessful stream");
          if (!event.delta) continue;
          first ??= clock();
          const completion = append(event.delta);
          text = completion.text;
          if (completion.stop) {
            ready = clock();
            if (!drain) return finish();
          }
        }
        if (event.type === "response.refusal.delta" && ready === null) refused = true;
        if (event.type === "response.failed" || event.type === "error") {
          throw Error("Unsuccessful stream");
        }
        if (event.type === "response.completed" || event.type === "response.incomplete") {
          if (
            event.type === "response.incomplete" &&
            event.response?.incomplete_details?.reason !== "max_output_tokens"
          ) {
            throw Error("Incomplete response");
          }
          return finish(event.response);
        }
      }
    }
    throw Error("Missing terminal usage event");
  } catch (error) {
    // Once the editor would have closed the stream, a lost receipt affects
    // accounting only. Do not copy response data or transport errors into logs.
    if (ready === null || !drain) throw error;
    return finish();
  }
}

async function main() {
  const [file, out, flag] = process.argv.slice(2);
  if (!file || !out || process.argv.length > 5 || (flag !== undefined && flag !== "--no-drain"))
    throw Error("Expected reconstructed Go JSON and results JSONL path [--no-drain]");

  const sweep = plan(cases(file), flag !== "--no-drain");
  const previous = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";
  const done = resume(previous, sweep);
  if (done.size === sweep.requests.length) return;

  const key = readKey();
  for (const request of sweep.requests) {
    if (done.has(pair(request))) continue;

    const { language, id, model } = request;
    let result;
    try {
      result = await trial(request, key);
    } catch (e) {
      const recoverable = [
        "HTTP 400",
        "Unsuccessful stream",
        "Incomplete response",
        "Missing terminal usage event",
      ];
      if (!recoverable.includes(e.message) && !["TimeoutError", "SyntaxError"].includes(e.name))
        throw Error(model + " " + id + " " + (e.message.startsWith("HTTP ") ? e.message : e.name));

      result = {
        language,
        id,
        model,
        error: recoverable.includes(e.message) ? e.message : e.name,
      };
    }

    const record = { ...result, fingerprint: sweep.fingerprint };
    fs.appendFileSync(out, JSON.stringify(record) + "\n", { mode: 0o600 });
  }
}

module.exports = { plan, resume, trial };

if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
