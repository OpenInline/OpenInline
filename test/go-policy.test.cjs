const { test } = require("node:test");
const assert = require("node:assert/strict");
const { invalidGoOffer, quietGoEnd } = require("../out/goPolicy");
const { unfinishedCopy } = require("../out/adjacent");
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
