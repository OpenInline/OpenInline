// Run in its own process. Replace fetch with the same in-memory FIM response
// for both packages so this measures parsing and preview work, without a model.
const assert = require("node:assert/strict");
const path = require("node:path");

const gap = {
  left: ("// sample source for lookup\n".repeat(180) + "func f() int {\n\ttotal := 0\n\t").slice(
    -4096,
  ),
  right: ("\n\treturn total\n}\n" + "// additional context\n".repeat(75)).slice(0, 1024),
};

function load(directory, version) {
  const root = path.resolve(directory);
  const manifest = require(path.join(root, "package.json"));
  assert.equal(manifest.name, "openinline");
  assert.equal(manifest.version, version);
  const { generate } = require(path.join(root, "out", "generation.js"));

  return (progress) =>
    generate(
      { base: "http://127.0.0.1/v1" },
      { model: "fixture", maxTokens: 1024, temperature: 0, multiline: "auto" },
      "fixture",
      new AbortController().signal,
      gap,
      "go",
      progress,
    );
}

async function main() {
  const runs = [load(process.argv[2], "0.5.2"), load(process.argv[3], "0.6.0")];
  const versions = ["0.5.2", "0.6.0"];
  const ignore = () => {};
  console.log("events\tcharacters\tversion\tround\tbatch\telapsed_ms\tcpu_ms");

  // Batch short samples to reduce the effect of timer precision. Both
  // versions process the same number of streams in each pair.
  for (const [events, batch] of [
    [16, 100],
    [64, 40],
    [128, 20],
    [512, 3],
    [1024, 1],
  ]) {
    const parts = Array.from({ length: events / 4 }, (_, i) => [
      "total",
      " +=",
      " " + (i + 1),
      "\n\t",
    ]).flat();
    const body =
      parts.map((text) => "data: " + JSON.stringify({ choices: [{ text }] }) + "\n\n").join("") +
      "data: [DONE]\n\n";
    global.fetch = async () => new Response(body);

    const previews = [[], []];
    for (const [index, run] of runs.entries()) {
      const result = await run((text) => previews[index].push(text));
      assert.equal(previews[index].length, events);
      assert.equal(result, previews[index].at(-1));
    }
    assert.deepEqual(previews[0], previews[1]);

    for (let round = -4; round < 20; round++) {
      for (const index of round % 2 ? [1, 0] : [0, 1]) {
        const initial = process.cpuUsage();
        const start = performance.now();
        for (let n = 0; n < batch; n++) await runs[index](ignore);
        const elapsed = performance.now() - start;
        const { user, system } = process.cpuUsage(initial);
        if (round >= 0) {
          console.log(
            [
              events,
              parts.join("").length,
              versions[index],
              round,
              batch,
              (elapsed / batch).toFixed(5),
              ((user + system) / 1000 / batch).toFixed(5),
            ].join("\t"),
          );
        }
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
