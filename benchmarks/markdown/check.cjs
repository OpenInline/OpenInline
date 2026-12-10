const assert = require("node:assert/strict");
const { finish, narrow } = require("./rules.cjs");
const cases = [
  ...require("./cases.json"),
  ...require("./passages.json"),
  ...require("./holdout.json"),
];
assert.equal(new Set(cases.map((c) => c.id)).size, 120);
for (const c of cases) {
  assert.equal(c.source.split("<gap>").length, 2);
  assert(c.answer.trim());
}
const test = (left, raw, right, expected) =>
  assert.equal(narrow({ left, right }, raw).text, expected);
test("Opened the ", "door. Also opened a window.", "", "door.");
test("Write a ", "short reply.\n\n## Next", "", "short reply.");
test("| Item | 1 ", "|\n| Wrong | 2 |", "", "|");
test("Use `", "cat` to read it.", "` here.", "cat");
test("Average: ", "3.14 seconds.", "", "3.14 seconds.");
test("1. Start\n", "2. Extra step", " Finish", "2.");
test("See ", "https://unknown.invalid", "", "");
test("See [help](https://", "unknown.invalid", ")", "");
test("See [help](", "./guide.md", ")", "./guide.md");
test("Lead: ", "@nobody", "", "");
test("~~~csv\na,b\n", "2,3", "", "");
test("~~~csv\na,b\n", "~~~", "", "~~~");
test("Total: ", "350", "", "350");
assert.equal(finish({ left: "Total: ", right: "" }, "350").reason, "number");
console.log("Validated Markdown fixtures and stopping examples.");
