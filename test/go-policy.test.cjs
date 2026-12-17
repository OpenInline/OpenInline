const { test } = require("node:test");
const assert = require("node:assert/strict");
const { invalidGoOffer, quietGoEnd } = require("../out/goPolicy");
const { unfinishedCopy } = require("../out/adjacent");
const { load } = require("./load-module.cjs");
const { unmatchedMember } = load("members", {
  vscode: { CompletionItemKind: { Method: 1, Function: 2, Field: 4, Property: 9 } },
});
const { Dismissal } = require("../out/dismissal");
const gap = (left, right = "") => ({ left: "package demo\n" + left, right });

test("Go declaration identity includes the receiver but ignores its name and pointer", () => {
  const source = gap("type Queue[T any] struct{}\nfunc (q *Queue[T]) Push(x T) {}\n\n");
  assert.ok(invalidGoOffer(source, "func (other Queue[T]) Push(x T) {"));
  assert.ok(invalidGoOffer(source, "type Queue struct {"));
  assert.ok(!invalidGoOffer(source, "func (s Stack) Push(x int) {"));
  assert.ok(!invalidGoOffer(source, "func Push(x int) {"));
  assert.ok(!invalidGoOffer(gap("func init() {}\n"), "func init() {}"));
  assert.ok(!invalidGoOffer(gap("func f() {}\nfunc g(){\n"), "type f struct{}"));
  assert.ok(invalidGoOffer(gap("func main() {}\n\nfunc ma"), "in() {"));
  assert.ok(invalidGoOffer(gap("", "\n\nfunc main() {}"), "func main() {"));
  assert.ok(!invalidGoOffer(gap("// func main() {}\n"), "func main() {"));
});

test("Go duplicate checks include the rest of the identifier after the cursor", () => {
  for (const receiver of ["", "(s *Store) "]) {
    const head = "func " + receiver;
    const source = (name) => gap(head + name + "() {}\n" + head + "Re", "File() {}");
    assert.equal(invalidGoOffer(source("Read"), "ad"), false);
    assert.equal(invalidGoOffer(source("ReadFile"), "ad"), true);
  }
});

test("avoid impossible statements in Go imports, structs and package scope", () => {
  for (const left of ["func main() {}\n\n", "type Box struct {\n\t", "import (\n\t"]) {
    for (const s of ["if errors > 0 {", "return err", "items := read()", "defer close()"]) {
      assert.ok(invalidGoOffer(gap(left), s), s);
    }
  }
  for (const s of [
    "var (",
    "import (",
    "func (s *Server) Stop() {",
    "var f = func() {}",
    "type Alias = string",
  ]) {
    assert.ok(!invalidGoOffer(gap(""), s), s);
  }
  for (const left of [
    "func main() {\n",
    "func main(){\n if ok {\n }\n",
    "var x = func(){\n",
    "var s = `text\n",
    "/* comment\n",
  ]) {
    assert.ok(!invalidGoOffer(gap(left), "return nil"), left);
  }
  assert.ok(!invalidGoOffer({ left: "truncated\n", right: "" }, "return nil"));
  assert.ok(!invalidGoOffer(gap("type Box struct {\n"), 'ID string `json:"id"`'));
  assert.ok(!invalidGoOffer(gap("import (\n"), 'io "io"'));
});

test("quiet only at a blank EOF after a complete Go function", () => {
  for (const eol of ["\n", "\r\n"]) {
    assert.ok(quietGoEnd(gap(["func f() {", '  println("}")', "}", "", ""].join(eol))));
  }
  for (const source of [
    gap("func f() {}"),
    gap("func f() {}\n\nf"),
    gap("type T struct{}\n"),
    gap("func f() {}\n", "\nfunc next() {}"),
    gap("func f(){\n if ok {\n }\n"),
    gap("var example = `\nfunc f() {}\n"),
    gap("/* func main() {}\n"),
    gap("var X = Box{}\n"),
  ]) {
    assert.equal(quietGoEnd(source), false);
  }
});

test("long unfinished adjacent copies are checked after the final token", () => {
  const first =
    'if err := writeReport(writer, rows); err != nil {\n\tcleanup()\n\trecordFailure(err)\n\treturn fmt.Errorf("report: %w", err)\n}';
  const prefix = first.slice(0, -12);
  assert.equal(unfinishedCopy(gap(first + "\n\n"), prefix), "repetition");
  assert.equal(unfinishedCopy(gap("", "\n" + first), prefix), "suffix");
  assert.equal(unfinishedCopy(gap(first + "\n\n"), prefix + "different"), undefined);
  assert.equal(unfinishedCopy(gap(first + "\n\n"), "if err := writeReport("), undefined);
});

test("missing member checks fail open for partial, unavailable or ambiguous evidence", () => {
  const list = {
    items: [
      { label: "Scan()", kind: 1 },
      { label: { label: "Text" }, kind: 1 },
      { label: "Err", kind: 1 },
    ],
  };
  assert.ok(unmatchedMember("scanner.", "ReadSlice()", list));
  assert.ok(!unmatchedMember("scanner.", "Text()", list));
  assert.ok(!unmatchedMember("scanner.", "ReadSlice()", { ...list, isIncomplete: true }));
  assert.ok(!unmatchedMember("scanner.", "ReadSlice()"));
  assert.ok(!unmatchedMember("scanner.Re", "adSlice()", list));
  assert.ok(!unmatchedMember("scanner.", "Name", list));
  assert.ok(!unmatchedMember("scanner.", "ReadSlice()", { items: [...list.items, {}] }));
});

test("Escape only hides the same resulting line, with bounded lifetime and document identity", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const d = new Dismissal(() => {});
  let text = "return ";
  const doc = { version: 1, lineAt: () => ({ text }) };
  const pos = {
    line: 4,
    character: text.length,
    isEqual(p) {
      return p === this;
    },
  };
  const editor = { document: doc, selection: { active: pos } };
  d.track(doc, pos, "value");
  d.hide();
  assert.ok(!d.matches(doc, pos, "value"));
  d.track(doc, pos, "value");
  d.reject(editor);
  assert.ok(d.matches(doc, pos, "value"));
  assert.ok(!d.matches(doc, pos, "values"));
  assert.ok(!d.matches({ ...doc }, pos, "value"));
  assert.ok(!d.matches(doc, { ...pos, line: 5 }, "value"));
  text += "v";
  doc.version++;
  assert.ok(d.matches(doc, { ...pos, character: text.length }, "alue"));
  t.mock.timers.tick(8000);
  assert.ok(!d.matches(doc, { ...pos, character: text.length }, "alue"));
});

test("scope checks honor continued initializers, comments and bounded long-file context", () => {
  assert.equal(invalidGoOffer(gap("var input =\n"), "readInput()"), false);
  assert.equal(invalidGoOffer(gap("func Run() {}\n"), "// Run runs it.\nfunc Run() {}"), true);
  const source = gap("func Run() {}\n" + "// comment\n".repeat(2000));
  const window = { left: source.left.slice(-2048), right: "" };
  assert.equal(
    invalidGoOffer(window, "func Run() {}", () => source.left),
    true,
  );
  assert.equal(invalidGoOffer(window, "func Run() {}"), false);
});

test("only code selectors initiate a lookup, and fields never wait for it", async () => {
  const pending = Promise.withResolvers();
  let lookups = 0;
  const { MemberCheck } = load("members", {
    vscode: {
      commands: {
        executeCommand() {
          lookups++;
          return pending.promise;
        },
      },
    },
  });
  const members = new MemberCheck();
  for (const left of ["// item.", 's := "item.', "/* doc\nitem.", "s := `text\nitem.", "other"]) {
    assert.equal(members.start({}, {}, left, 200), undefined);
  }
  const check = members.start({}, {}, "value := item.", 200);
  assert.equal(check("Title"), false);
  await Promise.resolve();
  assert.equal(lookups, 1);
  pending.resolve({ items: [] });
  assert.equal(await check("Title()"), false);
});

test("timeouts and missing completion providers do not block generation", async () => {
  let calls = 0;
  let resolve;
  const { MemberCheck } = load("members", {
    vscode: {
      commands: {
        executeCommand() {
          calls++;
          return new Promise((r) => {
            resolve = r;
          });
        },
      },
    },
  });
  const m = new MemberCheck();
  assert.equal(await m.lookup({}, {}, 0), undefined);
  assert.equal(await m.lookup({}, {}, 2), undefined);
  assert.equal(await m.lookup({}, {}, 2), undefined);
  assert.equal(calls, 1);
  resolve();
});
