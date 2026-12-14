// Only synthetic fixtures go to the loopback server. No editor settings,
// workspace paths or API keys are needed. Never execute model output here.
const assert = require("node:assert/strict");
const { completionStream } = require("../../out/completion");
const { windowFor, promptFor } = require("../../out/fim");
const { complete, endpoint, validModelId } = require("../../out/transport");
const { relatedSource } = require("../../out/scope");
const { inputs } = require("./abstention.cjs");

const selectors = [
  ["Order", "total including tax", "GrossCents", "TaxRate", "int"],
  ["Item", "available quantity", "UnitsFree", "Reserved", "int"],
  ["Event", "creation time", "CreatedUnix", "Attempts", "int64"],
  ["User", "public display name", "ScreenLabel", "Handle", "string"],
  ["Document", "original filename", "UploadName", "Mime", "string"],
  ["Invoice", "billing currency", "CurrencyISO", "InvoiceKey", "string"],
  ["Config", "server address", "ListenAddr", "BasePath", "string"],
  ["Match", "remaining seconds", "ClockLeft", "ClockElapsed", "int"],
  ["Account", "login permitted", "CanSignIn", "Locked", "bool"],
  ["Plan", "monthly price", "FeePerMonth", "Seats", "int"],
  ["Cell", "row number", "RowIndex", "ColumnIndex", "int"],
  ["Sample", "pressure in pascals", "PressurePa", "Kelvin", "float64"],
];

// Hold the cursor and request constant. The sibling type has two fields.
// A pair of signatures can supply the answer, or distract from a field.
function* goCases() {
  for (const kind of ["method", "field"]) {
    for (const [index, [type, hint, name, other, result]] of selectors.entries()) {
      const source = `package sample\n\n// Read returns the ${hint}.\nfunc Read(v ${type}) ${result} {\n\treturn v.<gap>\n}\n`;
      const fields = kind === "field" ? [name, other].sort() : ["Code", "Key"];
      const declaration = `type ${type} struct {\n${fields.map((f) => "\t" + f + " " + result).join("\n")}\n}`;
      const choices = [name, other].sort();
      if (index % 2) choices.reverse();
      const signatures =
        kind === "field" ? ["String() string", "ID() int"] : choices.map((n) => n + "() " + result);
      const methods = signatures.map((s) => `func (v ${type}) ${s}`);
      const sibling = [
        "package sample",
        "",
        declaration,
        "// Unrelated helpers.\n".repeat(112),
        ...methods.map((s) => s + ' { panic("body-marker") }'),
      ].join("\n");
      const current = relatedSource("types.go", sibling, 2);
      const expanded = relatedSource("types.go", sibling, 2, true);
      assert.equal(current.text, declaration);
      assert.equal(expanded.text, [declaration, ...methods].join("\n"));
      const variants = [
        ["none", []],
        ["current", [current]],
        ["signatures", [expanded]],
      ];
      // Rotate the order so each variant goes first equally often.
      for (let i = 0; i < variants.length; i++) {
        const [variant, snippets] = variants[(i + index) % variants.length];
        yield {
          id: kind + index + "-" + variant,
          language: "go",
          source,
          snippets,
          expected: name + (kind === "method" ? "()" : ""),
        };
      }
    }
  }
}

function cases(suite) {
  if (suite === "selectors") return [...goCases()];
  if (suite === "abstention") return inputs();
  if (suite === "rust" || suite === "generic") {
    return require("./rust.json").map(({ id, source }) => ({ id, source, language: suite }));
  }
  throw Error("Choose selectors, abstention, rust or generic");
}

async function run([suite, url, model]) {
  const server = { base: endpoint(url) };
  assert(validModelId(model), "Provide a model ID");
  for (const { id, language, source, snippets = [], expected } of cases(suite)) {
    const [left, right] = source.split("<gap>");
    const start = performance.now();
    const gap = windowFor({ left, right }, "responsive", 0, 0, undefined, language);
    const prompt = promptFor(gap, "qwen", snippets, "handlers.go");
    const append = completionStream(gap, "auto", language);
    const options = { maxTokens: language === "markdown" ? 24 : 128, temperature: 0 };
    const chunks = [];
    let first = null,
      text = "";
    for await (const part of complete(server, model, prompt, AbortSignal.timeout(3000), options)) {
      if (!part) continue;
      first ??= performance.now() - start;
      chunks.push(part);
      const result = append(part);
      text = result.text;
      if (result.stop) break;
    }
    const ms = performance.now() - start;
    const match = expected === undefined ? undefined : text.trim() === expected;
    console.log(JSON.stringify({ id, ms, first, text, match, chunks }));
  }
}

if (require.main === module)
  run(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
module.exports = { cases, selectors };
