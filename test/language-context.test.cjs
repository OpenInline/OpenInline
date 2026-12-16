const { test } = require("node:test");
const assert = require("node:assert/strict");
const { languageAnchor, languageSource } = require("../out/languageContext");
const { definitionLanguage } = require("../out/languages");

test("additional providers receive a single receiver or call offset, never generic text", () => {
  for (const [id, source, target, member] of [
    ["java", "use();\n  return items.ge", "items", "ge"],
    ["typescriptreact", "{store?.loa", "store", "loa"],
    ["javascript", "fetch( ", "fetch", undefined],
    ["rust", "let result = Record::", "Record", ""],
    ["python", "x = café.", "café", ""],
  ]) {
    assert.deepEqual(languageAnchor(source, id), { index: source.indexOf(target), member });
  }
  for (const [source, id] of [
    ["name.", "ruby"],
    ["name.", "markdown"],
    ["name.", "go"],
    ["if (", "java"],
    ["// row.", "java"],
    ["# user.", "python"],
    ['"row.', "typescript"],
    ["/* item.", "rust"],
    ["3.", "java"],
    ['"""abc\nrow.', "python"],
    ["no identifier", "javascript"],
  ])
    assert.equal(languageAnchor(source, id), undefined, source);
  assert.equal(definitionLanguage("javascriptreact", "lib.mjs"), "javascript");
  assert.equal(definitionLanguage("typescript", "app.tsx"), "typescriptreact");
  assert.equal(definitionLanguage("javascript", "test.ts"), undefined);
  assert.equal(definitionLanguage("python", "config.json"), undefined);
});

test("rank matching members before imports and exclude unrelated names, values and bodies", () => {
  const source = [
    "import tools.Clock;",
    "import tools.Key;",
    "public class Store {",
    '    String token = "secret";',
    "    public Clock now() { return clock; }",
    "    public Key lookup(int index) { return keys.get(index); }",
    "    public Key locate() { return current; }",
    "}",
    "class Other {",
    "    Key lost();",
    "}",
  ].join("\n");
  const extract = (bytes) => languageSource("/private/Store.java", source, 2, "java", "lo", bytes);
  const lines = "public class Store\n  public Key lookup(int index)\n  public Key locate()";
  assert.deepEqual(extract(3072), { name: "Store.java", text: "import tools.Key;\n" + lines });
  assert.equal(extract(lines.length).text, lines);
  assert.equal(extract(1), undefined);
  assert.equal(languageSource("Store.java", source, 3, "java", "", 200), undefined);
  assert.equal(
    languageSource("Store.java", source, 5, "java", undefined, 200).text,
    "import tools.Key;\npublic Key lookup(int index)",
  );
});

test("signature selection handles built-in code languages and UTF-8 boundaries", () => {
  for (const [lang, source, want] of [
    [
      "python",
      "class Row:\n    def load(self, key: int) -> str: return secret()",
      "class Row\n  def load(self, key: int) -> str",
    ],
    [
      "rust",
      "pub struct Row {\n    pub id: u8,\n}\nimpl Row {\n    pub fn load(&self) -> u8 { self.id }\n}",
      "pub struct Row\n  pub fn load(&self) -> u8",
    ],
    [
      "typescriptreact",
      "export interface Row {\n  load(id: number): Item;\n  id: number;\n}",
      "export interface Row\n  load(id: number): Item",
    ],
    [
      "javascriptreact",
      "export class Row {\n  load(id) { return privateData; }\n}",
      "export class Row\n  load(id)",
    ],
    [
      "typescript",
      "export const load = (id: number) => privateData[id];",
      "export const load = (id: number) =>",
    ],
    [
      "javascript",
      "export function load(id) { return privateData[id]; }",
      "export function load(id)",
    ],
  ]) {
    assert.equal(languageSource("demo", source, 0, lang, "lo", 1024)?.text, want, lang);
  }
  const text = "class Café";
  assert.equal(languageSource("x.java", text, 0, "java", "", text.length), undefined);
  assert.equal(languageSource("x.java", text, 0, "java", "", Buffer.byteLength(text)).text, text);
  for (const row of [
    "class C<|fim_middle|>",
    "// secret",
    "const secret = 42;",
    'print("secret")',
  ]) {
    assert.equal(languageSource("x.java", row, 0, "java", "", 100), undefined);
  }
});

test("member lookup skips template contents and calls inside nested bodies", () => {
  for (const [language, source] of [
    ["typescript", "class Report {\n  text = `\n  send(privateText)\n  `;\n}"],
    ["javascript", "class Report {\n  static {\n  send(privateText);\n  }\n  sendReport() {}\n}"],
    [
      "java",
      "class Report {\n  void run() {\n  send(privateText);\n  }\n  void sendReport() {}\n}",
    ],
    ["typescript", "class Report { /*\n  send(privateText)\n  */\n}"],
  ]) {
    const snippet = languageSource("report", source, 0, language, "send", 512);
    assert.ok(snippet);
    assert.doesNotMatch(snippet.text, /privateText/);
    if (source.includes("sendReport()")) assert.match(snippet.text, /sendReport\(\)/);
  }
});
