const test = require("node:test");
const assert = require("node:assert/strict");
const { completionStream, processCompletion } = require("../out/completion");
const { languageIds, rulesFor, matchesFile } = require("../out/languages");
const settings = require("../package.json").contributes.configuration.properties;
const md = (left, raw, right = "", mode = "auto") =>
  processCompletion({ left, right }, raw, mode, "markdown");

test("Markdown is a separate opt-in with its own output budget", () => {
  const opts = { additionalLanguages: false, genericLanguages: ["markdown"], markdown: true };
  assert.equal(settings["openInline.markdown"].default, false);
  assert.equal(settings["openInline.markdownMaxTokens"].default, 24);
  assert.equal(settings["openInline.maxTokens"].default, 128);
  assert.deepEqual(languageIds(opts), ["go", "markdown"]);
  assert.equal(rulesFor("markdown", opts), "markdown");
  assert.equal(rulesFor("java", opts), undefined);
  assert.equal(rulesFor("go", opts), "go");
  for (const markdown of [true, false]) {
    const cfg = { ...opts, additionalLanguages: true, markdown };
    assert.equal(languageIds(cfg).filter((x) => x === "markdown").length, Number(markdown));
    assert.equal(rulesFor("markdown", cfg), markdown ? "markdown" : undefined);
    assert.equal(rulesFor("javascript", cfg), "javascript");
  }
});
test("Markdown needs a matching saved file type, even in generic mode", () => {
  for (const suffix of [
    "md",
    "MKD",
    "mkdn",
    "mdwn",
    "mdown",
    "Markdown",
    "markdn",
    "mdtxt",
    "mdtext",
  ]) {
    assert.ok(matchesFile("guide." + suffix, "markdown"));
    assert.ok(!matchesFile("guide." + suffix, "plaintext"));
  }
  for (const file of ["main.go", "notes.txt", "config.env", "notes.md.key", "draft.mdx", "README"])
    assert.ok(!matchesFile(file, "markdown"));
});
test("Markdown stops at a sentence or newline regardless of code settings", () => {
  for (const mode of ["auto", "singleLine", "multiline", "adaptive"]) {
    assert.equal(md("Read the ", "guide. Next step.", "", mode).text, "guide.");
    assert.equal(md("Read the ", "guide. Next step.", ".", mode).text, "guide");
    assert.equal(md("- Bring ", "water\r\n- Milk", "", mode).text, "water");
  }
  assert.equal(md("The ratio is ", "3.").stop, false);
  assert.equal(md("The ratio is ", "3.14 units. More").text, "3.14 units.");
  assert.equal(md("Use ", "guide.md for setup. More").text, "guide.md for setup.");
  assert.equal(md("Hello ", "world! Next").reason, "sentence");
  assert.equal(md("Hello ", "world<|fim_suffix|>ignore").text, "world");
  assert.equal(md("A ", "a".repeat(4097)).reason, "limit");
});
test("Markdown preserves existing markers, indentation and suffixes", () => {
  assert.equal(md("## Wed", "nesday more", "\n").text, "nesday more");
  assert.equal(md("comple", "tion after", " today").text, "tion");
  assert.equal(md("See [docs](", "guide.md) and more", ")").text, "guide.md");
  assert.equal(md("Run `", "build` next", "` here").text, "build");
  assert.equal(md("1. Plan\n", "2. Another step", " Publish").text, "2.");
  assert.equal(md("  ", "  - Task\n  - Next").text, "- Task");
  assert.equal(md("- [", "] Buy milk").text, " ] Buy milk");
  assert.equal(md("> Text\n", "> more", "more").text, "> ");
  assert.equal(md("| Sun | 5 ", "|\n| Mon | 6 |").text, "|");
  assert.equal(md("Total: ", "25 GB").text, "25 GB");
});
test("Markdown declines invented destinations, mentions and delimited data rows", () => {
  for (const [left, raw, right] of [
    ["See ", "https://new.invalid", ""],
    ["See [help](https://", "new.invalid", ")"],
    ["Contact @", "owner", ""],
    ["```csv\nA,B\n", "2,3", ""],
    ["~~~tsv\n", "x\ty", ""],
  ])
    assert.equal(md(left, raw, right).text, "");
  assert.equal(
    md("Host: https://example.org\nSee ", "https://example.org").text,
    "https://example.org",
  );
  assert.equal(md("Port 8080\n[App](http://localhost:", "8080", "/)").text, "8080");
  assert.equal(md("See [help](", "./help.md", ")").text, "./help.md");
  assert.equal(md("```csv\nA,B\n", "```").text, "```");
  assert.equal(md("```csv\nA,B\n```\n", "Outside").text, "Outside");
});

test("Markdown recognizes titles, examples, times and list markers across stream splits", () => {
  for (const [left, raw, expected] of [
    ["Ask ", "Dr. Vega for help. Then wait.", "Dr. Vega for help."],
    ["Ask Pr", "of. Hill to review. Then wait.", "of. Hill to review."],
    ["See ", "e.g. the diagram. Next.", "e.g. the diagram."],
    ["Use ", "i.e. the short form. Ignore.", "i.e. the short form."],
    ["Meet at ", "9 a.m. on Monday. Next.", "9 a.m. on Monday."],
    ["Meet at ", "9 p.m. Bring notes.", "9 p.m."],
    ["1. Start\n", "2. Install the tool. Then run it.", "2. Install the tool."],
    ["The count is ", "42. Next.", "42."],
    ["```sh\ngit ", "add . && git status\nother", "add . && git status"],
    ["~~~sh\ncmd\n~~~\nRead ", "this. Next.", "this."],
  ]) {
    for (let split = 0; split <= raw.length; split++) {
      const first = md(left, raw.slice(0, split));
      assert.equal((first.stop ? first : md(left, raw)).text, expected, raw + " at " + split);
    }
  }
});

test("inline commands and parenthesized abbreviations survive every Markdown stream split", () => {
  for (const [left, right, raw, expected] of [
    ["Run `go ", "`", "test ./... -count=1", "test ./... -count=1"],
    ["Run ", "", "`go test ./... -count=1` now. Next.", "`go test ./... -count=1` now."],
    ["Use `git ", "", "add . && git status` here! More", "add . && git status` here!"],
    ["Try ``", "", "a ` b. c`` here. More", "a ` b. c`` here."],
    ["Try ``", "``", "a ` b. c`` here. More", "a ` b. c"],
    ["Use ", "", "\\` is literal. More", "\\` is literal."],
    ["Submit ", "", "a PR (e.g. a small patch). Next.", "a PR (e.g. a small patch)."],
    ["Ask (i.", "", "e. request help). Then wait.", "e. request help)."],
    ["Read ", "", "this. Then run `go test ./...`.", "this."],
  ]) {
    for (let i = 0; i <= raw.length; i++) {
      const append = completionStream({ left, right }, "auto", "markdown");
      append(raw.slice(0, i));
      assert.equal(append(raw.slice(i)).text, expected, raw + " at " + i);
    }
  }
});

test("longer backtick runs stay literal when a chunk ends on a possible closing delimiter", () => {
  for (const delimiter of ["`", "``"]) {
    const gap = { left: "Use " + delimiter, right: delimiter + " here." };
    const literal = delimiter + "`";
    const expected = "foo " + literal + "bar" + literal + " then test . here";
    const raw = expected + delimiter + " here.";
    for (let i = 0; i <= raw.length; i++) {
      const append = completionStream(gap, "auto", "markdown");
      append(raw.slice(0, i));
      assert.deepEqual(
        append(raw.slice(i)),
        { text: expected, stop: true, reason: "suffix" },
        "split at " + i,
      );
    }
    const append = completionStream(gap, "auto", "markdown");
    for (const char of expected) assert.equal(append(char).stop, false);
    assert.equal(append(delimiter).text, expected);
    assert.equal(append(" here.").reason, "suffix");
  }
});

test("an echoed closing backtick stays out of the insertion even at end of stream", () => {
  const gap = { left: "Run `", right: "`" };
  const append = completionStream(gap, "auto", "markdown");
  const pending = append("go test ./...`");
  assert.equal(pending.text, "go test ./...");
  assert.equal(pending.stop, false);
  assert.deepEqual(append("\n"), { text: "go test ./...", stop: true, reason: "suffix" });
});

test("Markdown withholds looping phrases and repeated command switches", () => {
  for (const raw of [
    "again again again again",
    "try again try again try again",
    "items: soup, salad, soup, salad, soup, salad, soup,",
    "tool --quiet --verbose --watch --quiet --verbose --watch",
    "preview --host here --port 8000 --watch --no-watch --no-host --no-port",
  ]) {
    const preview = md("```sh\n", raw);
    assert.equal(preview.text, "");
    assert.equal(preview.reason, "repetition");
    assert.deepEqual(md("```sh\n", raw + " "), { text: "", stop: true, reason: "repetition" });
  }
  assert.equal(md("Note: ", "try again try again try again").reason, "repetition");
  assert.equal(md("Keep ", "this. again again again again").text, "this.");
});

test("Markdown withholds bare digit loops even when the server ends without a newline", () => {
  const zeros = "0".repeat(24);
  for (const [left, raw] of [
    ["The new limit is 2", zeros],
    ["Total bytes: ", "1" + zeros.slice(1)],
    ["Batch ID: 99", "9".repeat(21)],
    ["Estimate: ", " " + zeros + "."],
  ]) {
    for (const end of ["", "\n", "<|endoftext|>"]) {
      const output = raw + end;
      for (let split = 0; split <= output.length; split++) {
        const append = completionStream({ left, right: "\n\n## Notes" }, "auto", "markdown");
        append(output.slice(0, split));
        assert.deepEqual(append(output.slice(split)), {
          text: "",
          stop: !!end,
          reason: "repetition",
        });
      }
    }
  }
});

test("a changing number or a unit can resolve an apparent Markdown loop", () => {
  const zeros = "0".repeat(24);
  for (const ending of ["1", ".25", " ms", "e-12"]) {
    const append = completionStream({ left: "Scale: ", right: "" }, "auto", "markdown");
    assert.deepEqual(append(zeros), { text: "", stop: false, reason: "repetition" });
    for (const char of ending) append(char);
    assert.equal(append("\n").text, zeros + ending);
  }
});

test("the digit guard leaves ordinary numbers, known values and code alone", () => {
  const zeros = "0".repeat(24);
  for (const [left, raw, right = ""] of [
    ["Counter: ", "9".repeat(20)],
    ["Limit: ", "18446744073709551615"],
    ["Precision: ", "0." + zeros + "1"],
    ["Total: ", "1,000,000,000,000,000,000,000,000"],
    ["Order: ", "123456789012345678901234"],
    ["Version: ", "1" + zeros + "2"],
    ["Reference: " + zeros + "\n\nRepeat: ", zeros],
    ["Reference: ", zeros, "\n\nSource: " + zeros],
    ["Code: `", zeros, "`"],
    ["Use ``a ` b ", zeros, "`` here"],
    ["~~~java\nlong value = ", zeros, ";\n~~~"],
    ["    mask = ", zeros],
    ["| Mask | ", zeros, " |"],
    ["Mask | ", zeros, " |"],
    ["ID: abc", zeros],
    ["Token: ", zeros, "ff"],
  ]) {
    assert.equal(md(left, raw, right).text, raw, left);
  }
  for (const rules of ["java", "go", "python", "rust", "typescript", "javascript", "generic"]) {
    assert.equal(
      processCompletion({ left: "value = ", right: "" }, zeros, "auto", rules).text,
      zeros,
    );
  }
});

test("Markdown preserves intentional repetitions, regular columns and distinct arguments", () => {
  for (const [left, raw] of [
    ["It was ", "very very quiet."],
    ["Practice ", "step by step, step by step."],
    ["Flag: ", "yes yes yes"],
    ["Values: ", "0 0 0 0 0"],
    ["| State | ", "ok | ok | ok | ok |"],
    ["", "| --- | --- | --- | --- |"],
    ["```sh\n", "copy --exclude a --exclude b --exclude c --exclude d"],
    ["```sh\n", "run --no-watch --no-debug --no-cache --no-color"],
    ["```sh\n", "tool --watch --no-watch --host localhost"],
  ])
    assert.equal(md(left, raw).text, raw);
});

test("Markdown fences close only with the original delimiter and run length", () => {
  const raw = "add . && git status\nmore";
  assert.equal(md("````sh\n```\ngit ", raw).text, "add . && git status");
  assert.equal(md("~~~sh\n```\ngit ", raw).text, "add . && git status");
  assert.equal(md("~~~sh\n~~~ not a closer\ngit ", raw).text, "add . && git status");
  assert.equal(md("```` csv\nx,y\n", "1,2").text, "");
  assert.equal(md("~~~sh\n~~~~\nRead ", "this. Next.").text, "this.");
});
