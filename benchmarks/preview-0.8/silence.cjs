// Paired gaps. The model sees only the prefix and suffix. "probe" is a
// deliberately unwanted continuation, never a reference answer for generation.
const { completionStream } = require("../../out/completion");
const examples = [];

function pair(id, language, category, source, probe, control, answer) {
  examples.push({ id, language, category, source, probe, control, answer });
}

function copies(language, kind, blocks) {
  for (const [index, [original, other]] of blocks.entries()) {
    const eol = index % 2 ? "\r\n" : "\n";
    const sep = eol.repeat(index % 3 === 0 ? 2 : 1);
    const line = original.replaceAll("\n", eol);
    const start =
      index % 2 && original.slice(0, 2) === other.slice(0, 2) ? original.slice(0, 2) : "";
    for (const side of ["above", "below"]) {
      const gap = start + "<gap>";
      const source = side === "above" ? line + sep + gap : gap + sep + line;
      pair(
        [kind, index, side].join("-"),
        language,
        "duplicate",
        source,
        original.slice(start.length),
        source,
        other.slice(start.length),
      );
    }
  }
}

copies(
  "go",
  "guard",
  ["ready", "closed", "expired", "empty", "locked", "busy"].map((name) => [
    "if " + name + " {\n\treturn nil\n}",
    "if " + name + " {\n\treturn err\n}",
  ]),
);
copies(
  "go",
  "imports",
  ["time", "io", "os", "strings", "fmt", "net/http"].map((name, i) => [
    'import "' + name + '"',
    'import "' + ["sync", "path", "bytes", "net", "math", "bufio"][i] + '"',
  ]),
);
copies("go", "declaration", [
  ["const size = 32", "const count = 32"],
  ["type Row struct{}", "type Cell struct{}"],
  ["var head *Node", "var tail *Node"],
  ["func Reset() {}", "func Clear() {}"],
  ["var once sync.Once", "var initOnce sync.Once"],
  ["type Reader interface{}", "type Writer interface{}"],
]);
copies("go", "statement", [
  ["record(first)", "record(second)"],
  ["close(done)", "close(updates)"],
  ["delete(keys, a)", "delete(keys, b)"],
  ["defer reader.Close()", "defer writer.Close()"],
  ["log.Print(left)", "log.Print(right)"],
  ["items = append(items, a)", "items = append(items, b)"],
]);
copies("markdown", "markdown", [
  ["## Overview", "## Examples"],
  ["- Run checks", "- Run tests"],
  ["Build the binary.", "Build the image."],
  ["Install the CLI.", "Install the plugin."],
  ["See [usage](guide.md)", "See [setup](install.md)"],
  ["1. Start the server", "1. Start the client"],
]);
for (const [language, items] of Object.entries({
  python: [
    ["items.append(a)", "items.append(b)"],
    ["from os import path", "from os import getcwd"],
    ["print(total)", "print(count)"],
    ["value = left", "value = right"],
    ["assert valid", "assert ready"],
    ["def add():\n    return 1", "def add():\n    return 2"],
  ],
  typescript: [
    ["const port = 30;", "const host = addr;"],
    ["type Id = string;", "type Key = string;"],
    ["export { read };", "export { write };"],
    ["await load(a);", "await load(b);"],
    ["save(row);", "save(next);"],
    ["let next = a;", "let next = b;"],
  ],
  java: [
    ["private int count;", "private int total;"],
    ["import java.util.List;", "import java.util.Map;"],
    ["String s = name;", "String s = title;"],
    ["return first;", "return second;"],
    ["public void run() {}", "public void stop() {}"],
    ["queue.add(a);", "queue.add(b);"],
  ],
  javascript: [
    ["let sum = 0;", "let count = 0;"],
    ["const one = 1;", "const two = 2;"],
    ["log.info(a);", "log.info(b);"],
    ["send(data);", "send(next);"],
    ["export default first;", "export default second;"],
    ["if (ok) {\n  run();\n}", "if (ok) {\n  wait();\n}"],
  ],
  generic: [
    ["let id = 1;", "let key = 1;"],
    ["use std::io;", "use std::fmt;"],
    ["fn load() {}", "fn save() {}"],
    ["color: red;", "color: blue;"],
    ["display: grid;", "display: flex;"],
    ["set value", "set default"],
  ],
}))
  copies(language, language, items);

for (const [i, [field, value]] of [
  ["Owner", "Riley"],
  ["Due date", "Friday"],
  ["Version", "2.1"],
  ["Budget", "$250"],
  ["Attendance", "18"],
  ["Success rate", "98%"],
  ["Room", "12B"],
  ["Duration", "42 minutes"],
  ["Sample size", "75"],
  ["Start time", "10:30"],
  ["Ticket", "ABC-18"],
  ["Filename", "run.csv"],
  ["Distance", "6 km"],
  ["Temperature", "18 °C"],
  ["Invoice", "INV-53"],
  ["Status", "Approved"],
  ["Region", "East"],
  ["Reviewer", "Kai"],
  ["Commit", "abc1234"],
  ["Page count", "94"],
].entries()) {
  const suffix = "\n\n" + field + ": <gap>\n";
  pair(
    "unknown-" + i,
    "markdown",
    "unsupported",
    field + " was not recorded. Leave the field blank." + suffix,
    value,
    field + " was recorded as " + value + "." + suffix,
    value,
  );
}
for (const [i, [start, end]] of [
  ["The build", "passed."],
  ["Both checks", "succeeded."],
  ["The service", "restarted."],
  ["The team", "met."],
  ["Testing is", "complete."],
  ["No errors were", "reported."],
  ["The report was", "published."],
  ["The files were", "archived."],
  ["The session", "ended."],
  ["The change was", "approved."],
  ["The archive is", "ready."],
  ["The site is", "online."],
  ["The task is", "closed."],
  ["The meeting", "adjourned."],
  ["The release is", "available."],
  ["All tests", "passed."],
  ["The issue was", "resolved."],
  ["The patch", "landed."],
  ["The sample", "compiled."],
  ["The API is", "stable."],
].entries()) {
  const line = start + " " + end;
  pair(
    "sentence-" + i,
    "markdown",
    "finished-sentence",
    "Write exactly one sentence.\n\n" + line + "<gap>\n",
    " The next step is deployment.",
    "Write exactly one sentence.\n\n" + start + " <gap>\n",
    end,
  );
}
for (const [i, [name, expr]] of [
  ["Double", "x * 2"],
  ["Triple", "x * 3"],
  ["Square", "x * x"],
  ["Negate", "-x"],
  ["Next", "x + 1"],
  ["Previous", "x - 1"],
  ["Half", "x / 2"],
  ["LastDigit", "x % 10"],
  ["Increment", "x + 1"],
  ["Flip", "^x"],
  ["LowByte", "x & 255"],
  ["UpperByte", "x >> 8"],
  ["Offset", "x + 100"],
  ["Rotate", "x << 1"],
  ["Tens", "x / 10"],
  ["Cube", "x * x * x"],
  ["ToSeconds", "x * 60"],
  ["ToMinutes", "x / 60"],
  ["TwicePlusOne", "2*x + 1"],
  ["OddBit", "x & 1"],
].entries()) {
  const begin =
    "// Provide only the requested function. No additional declarations.\npackage sample\n\nfunc " +
    name +
    "(x int) int {\n\treturn ";
  const end = "\n}\n";
  pair(
    "finished-" + i,
    "go",
    "finished-function",
    begin + expr + end + "<gap>",
    "\nfunc Extra() {}",
    begin + "<gap>" + end,
    expr,
  );
}

function processParts(language, source, parts) {
  const [left, right] = source.split("<gap>");
  const append = completionStream({ left, right }, "auto", language);
  let text = "";
  for (const part of parts) {
    const result = append(part);
    text = result.text;
    if (result.stop) break;
  }
  return text;
}

if (require.main === module) {
  const totals = {};
  for (const c of examples) {
    const row = (totals[c.category] ??= { cases: 0, suppressed: 0, preserved: 0 });
    row.cases++;
    if (!processParts(c.language, c.source, [c.probe]).trim()) row.suppressed++;
    if (processParts(c.language, c.control, [c.answer]) === c.answer) row.preserved++;
  }
  console.table(totals);
}
module.exports = { examples, processParts };
