const { test } = require("node:test");
const assert = require("node:assert/strict");
const { segments } = require("../out/segments");
const { load } = require("./load-module.cjs");

function parts(before, text, language = "go") {
  let offset = 0;
  return segments(language, before, text).map((end) => {
    const result = text.slice(offset, end);
    offset = end;
    return result;
  });
}

test("call segments include punctuation and preserve nested arguments and quoted commas", () => {
  assert.deepEqual(parts("strings.Has", 'Prefix(line, "ERROR ")'), [
    "Prefix(",
    "line, ",
    '"ERROR ")',
  ]);
  assert.deepEqual(parts("line := ", "strings.TrimSpace(scanner.Text())"), [
    "strings.TrimSpace(",
    "scanner.Text())",
  ]);
  assert.deepEqual(parts("", 'check(a, fn(x, y), "a, b", `b,c`, []int{2, 3})'), [
    "check(",
    "a, ",
    "fn(x, y), ",
    '"a, b", ',
    "`b,c`, ",
    "[]int{2, 3})",
  ]);
  assert.deepEqual(parts("check(", "x, read(k, v), z)"), ["x, ", "read(k, v), ", "z)"]);
  assert.deepEqual(parts("", 'parse("a, b")'), ['parse("a, b")']);
  assert.deepEqual(parts("a.", "Map(x).Filter(y).String()"), ["Map(x).", "Filter(y).", "String()"]);
});

test("an existing comment or quote keeps call-like text together", () => {
  const text = "load(first, second)";
  assert.deepEqual(parts("// See ", text), [text]);
  assert.deepEqual(parts("value := `", text), [text]);
  assert.deepEqual(parts("print('", text, "python"), [text]);
});

test("a multiline step includes indentation, and signatures stay together", () => {
  assert.deepEqual(parts("func main", "() {\n\tstart()\n\tend()\n}"), [
    "() {\n\t",
    "start()\n\t",
    "end()\n",
    "}",
  ]);
  assert.deepEqual(parts("func", " read(a, b int) error {"), [" read(a, b int) error {"]);
  assert.deepEqual(parts("if ", "ready(x, y) {\n    run()\n}"), [
    "ready(x, y) {\n    ",
    "run()\n",
    "}",
  ]);
});

test("hybrid steps keep short lines whole and split long calls at outer arguments", () => {
  const expected = [
    "total += value\n\t",
    "fmt.Fprintf(",
    "w, ",
    '"%s, %d\\n", ',
    "strings.Trim(name, prefix), ",
    "total)\n\t",
    "count := len(values)\n\t",
    'fmt.Println("Total:", ',
    "total)",
  ];
  assert.deepEqual(parts("\t", expected.join("")), expected);
});

test("a line boundary resets call depth and preserves the indentation of the next line", () => {
  const expected = [
    "first, ",
    "normalize(a, b), ",
    "last)\n    ",
    "send(x, y)\n    ",
    "source.Map(key).",
    "Filter(test).",
    "Collect()",
  ];
  for (const language of ["go", "java", "javascript", "typescript", "python", "rust"]) {
    assert.deepEqual(parts("write(", expected.join(""), language), expected, language);
  }
});

test("multiline segmentation ignores indented short calls, signatures and control flow", () => {
  const expected = [
    "func display(name string, score int) {\n\t",
    "if isVisible(name, score, opts) {\n        ",
    "print(name, score)\n    ",
    "}\n",
    "}",
  ];
  assert.deepEqual(parts("", expected.join("")), expected);
  const method = "public void print(String name, int score) {\n    ";
  assert.deepEqual(parts("", method + "return;", "java"), [method, "return;"]);
});

test("call-like text inside a multiline literal or comment never creates argument steps", () => {
  for (const [language, open, close] of [
    ["go", "/*", "*/"],
    ["rust", "/*", "*/"],
    ["python", '"""', '"""'],
    ["javascript", "`", "`"],
    ["go", "`", "`"],
  ]) {
    const expected = [
      open + "\n  ",
      "write(first, second, third)\n",
      close + "\n",
      "write(",
      "first, ",
      "second, ",
      "third)",
    ];
    assert.deepEqual(parts("", expected.join(""), language), expected, language);
  }
});

function fixture(t, mode = "previewFirst", start = "strings.Has") {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  class Position {
    constructor(character) {
      this.character = character;
      this.line = 0;
    }
    isEqual(other) {
      return this.character === other.character;
    }
    isAfter(other) {
      return this.character > other.character;
    }
    translate(_, n) {
      return new Position(this.character + n);
    }
  }
  class Range {
    isEqual(other) {
      return this.start.isEqual(other.start) && this.end.isEqual(other.end);
    }
    constructor(start, end) {
      this.start = start;
      this.end = end;
      this.isEmpty = start.isEqual(end);
    }
  }
  const suggestion = 'Prefix(line, "ERROR ")';
  let source = start;
  let highlight;
  let margin;
  let scrollDuringStep = false;
  let restored;
  let next;
  const doc = {
    version: 1,
    languageId: "go",
    lineAt: () => ({ text: source, range: { end: new Position(source.length) } }),
    getText: ({ start, end }) => source.slice(start.character, end.character),
  };
  const editor = {
    document: doc,
    selection: { active: new Position(start.length), isEmpty: true },
    selections: [{}],
    options: { tabSize: 4 },
    async edit(apply) {
      apply({
        delete(range) {
          source = source.slice(0, range.start.character);
          doc.version++;
          controller.changed(doc, [{ text: "", range }]);
          editor.selection.active = range.start;
          controller.moved(editor);
        },
      });
      return true;
    },
    setDecorations() {},
  };
  const vs = {
    workspace: { getConfiguration: () => ({ get: (_, fallback) => fallback }) },
    Range,
    ThemeColor: class {},
    window: {
      activeTextEditor: editor,
      createTextEditorDecorationType({ after }) {
        highlight = after.width;
        margin = after.margin;
        return {
          dispose() {
            highlight = undefined;
          },
        };
      },
    },
    commands: {
      async executeCommand(command) {
        if (command.endsWith(".trigger")) {
          restored = controller.remainder(doc, editor.selection.active);
          return;
        }
        if (command === "setContext") return;
        const raw = (start + suggestion).slice(source.length);
        const added = next ?? (command.endsWith(".commit") ? raw : /^(?:\w+|, |\()/.exec(raw)[0]);
        const at = editor.selection.active;
        source += added;
        doc.version++;
        controller.changed(doc, [{ text: added, range: new Range(at, at) }]);
        editor.selection.active = new Position(source.length);
        controller.moved(editor);
        if (scrollDuringStep) controller.scrolled(editor, []);
      },
    },
  };
  const { Portions } = load("portions", { vscode: vs });
  const controller = new Portions();
  const command = {
    command: "openInline.recordAcceptance",
    arguments: [suggestion.length, 7, false],
  };
  controller.receive(editor, mode, suggestion, command);
  t.after(() => controller.clear());
  return {
    controller,
    editor,
    command,
    get restored() {
      return restored;
    },
    simulateScroll() {
      scrollDuringStep = true;
    },
    override: (value) => {
      next = value;
    },
    get margin() {
      return margin;
    },
    get highlight() {
      return highlight;
    },
    get inserted() {
      return source.slice(start.length);
    },
  };
}

for (const mode of ["previewFirst", "acceptFirst"]) {
  test(
    mode + " keeps the same boundaries after a pause and preserves the visible preview",
    async (t) => {
      const h = fixture(t, mode);
      const advance = () => h.controller.advance();
      if (mode === "previewFirst") {
        await advance();
        assert.equal(h.inserted, "");
        t.mock.timers.tick(1499);
        assert.equal(h.highlight, "7ch");
        t.mock.timers.tick(1);
        assert.equal(h.highlight, undefined);
        await advance();
        assert.equal(h.inserted, "");
      }
      await advance();
      assert.equal(h.inserted, "Prefix(");
      t.mock.timers.tick(2999);
      assert.equal(h.highlight, "6ch");
      t.mock.timers.tick(1);
      assert.equal(h.highlight, undefined);
      if (mode === "previewFirst") {
        await advance();
        assert.equal(h.inserted, "Prefix(");
        assert.equal(h.highlight, "6ch");
      }
      await advance();
      assert.equal(h.inserted, "Prefix(line, ");
      assert.equal(h.highlight, "9ch");
      await advance();
      assert.equal(h.inserted, 'Prefix(line, "ERROR ")');
      assert.equal(h.highlight, undefined);
    },
  );
}

test("a different native insertion stops further steps", async (t) => {
  const h = fixture(t, "acceptFirst");
  h.override("Print");
  await h.controller.advance();
  assert.equal(h.inserted, "Print");
  assert.equal(h.highlight, undefined);
  await h.controller.advance();
  assert.equal(h.inserted, "Print");
});

test("preview placement uses the width remaining to the next tab stop", async (t) => {
  for (const [prefix, cells] of [
    ["\t", 4],
    ["  \t", 2],
    ["\t \t", 3],
  ]) {
    await t.test(JSON.stringify(prefix), async (t) => {
      const h = fixture(t, "previewFirst", prefix);
      await h.controller.advance();
      assert.ok(h.margin.endsWith(" " + cells + "ch"));
    });
  }
});

test("scrolling during a native edit preserves the step, scrolling away while idle cancels it", async (t) => {
  const h = fixture(t, "acceptFirst");
  h.simulateScroll();
  await h.controller.advance();
  assert.equal(h.inserted, "Prefix(");
  assert.equal(h.highlight, "6ch");
  h.controller.scrolled({}, []);
  h.controller.scrolled(h.editor, [{ contains: () => true }]);
  assert.equal(h.highlight, "6ch");
  h.controller.scrolled(h.editor, [{ contains: () => false }]);
  assert.equal(h.highlight, undefined);
  await h.controller.back();
  assert.equal(h.inserted, "Prefix(");
});

test("movement, selection and changed versions invalidate a pending preview", async (t) => {
  for (const change of ["move", "select", "version"]) {
    await t.test(change, async (t) => {
      const h = fixture(t);
      await h.controller.advance();
      if (change === "move") h.editor.selection.active = h.editor.selection.active.translate(0, -1);
      if (change === "select") h.editor.selections.push({});
      if (change === "version") h.editor.document.version++;
      await h.controller.advance();
      assert.equal(h.highlight, undefined);
      assert.equal(h.inserted, "");
    });
  }
});

test("off leaves the shortcut inactive", async (t) => {
  const h = fixture(t, "off");
  await h.controller.advance();
  assert.equal(h.inserted, "");
  assert.equal(h.highlight, undefined);
});

test("step back reopens the exact portion, with no deletion after other edits", async (t) => {
  const h = fixture(t, "acceptFirst");
  const c = h.controller;
  await c.advance();
  await c.advance();
  await c.back();
  assert.equal(h.restored.command, h.command);
  assert.equal(h.restored.text, 'line, "ERROR ")');
  assert.equal(h.inserted, "Prefix(");
  assert.equal(h.highlight, "6ch");
  await c.back();
  assert.equal(h.inserted, "");
  assert.equal(h.highlight, "7ch");
  await c.advance();
  assert.equal(h.inserted, "Prefix(");
  h.editor.document.version++;
  await c.back();
  assert.equal(h.inserted, "Prefix(");
});

test("word boundaries preserve ordinary accented text and skip unpredictable widths", () => {
  const { fitsPreview } = load("portions", { vscode: {} });
  assert.ok(fitsPreview("é", "crire(un, deux)", 4, 80));
  assert.ok(!fitsPreview("x", "y(a, 😀)", 4, 80));
  assert.ok(!fitsPreview("x", "y(a, e\u0301)", 4, 80));
  assert.ok(!fitsPreview("\t\t", "one, two", 4, 12));
  assert.ok(fitsPreview("\t\t", "one, two", 4, 16));
  assert.ok(!fitsPreview("x", "a".repeat(121), 4, 0));
  assert.ok(!fitsPreview("x".repeat(513), "read(a, b)", 4, 0));
});

test("built-in languages group call arguments and only plain Markdown phrases", () => {
  const { segments } = require("../out/segments");
  for (const language of ["go", "java", "python", "javascript", "typescript", "rust"]) {
    assert.deepEqual(segments(language, "", "call(one, two)"), [5, 10, 14], language);
  }
  assert.deepEqual(segments("markdown", "", "First, then second."), [7, 19]);
  assert.deepEqual(segments("markdown", "", "See [list, detail](link)."), [25]);
});
