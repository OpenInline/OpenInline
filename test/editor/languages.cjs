const assert = require("node:assert/strict");
const { setTimeout: sleep } = require("node:timers/promises");
const { EndOfLine } = require("vscode");
const { cmd } = require("./fixture.cjs");
const goSamples = require("./go-samples.cjs");

// Omitting expected means the server must never receive a request.
// A null expectation means we expect a request but no suggestion.
function samples(test) {
  const { requests, metrics, state, until, mock } = test;
  return async function sample(name, language, source, response, expected) {
    const [left, right] = source.split("|");
    const seeded = Object.hasOwn(goSamples, name);
    const { doc, editor } = await test.open(name, seeded ? undefined : left + right);
    const eol = doc.eol === EndOfLine.CRLF ? "\r\n" : "\n";
    assert.equal(doc.languageId, language);
    await test.focus(editor, doc.positionAt(left.length));
    const prior = metrics().offered;
    const before = requests.length;
    mock.reply = response;
    await cmd("openInline.trigger");
    if (expected === undefined) {
      await sleep(200);
      assert.equal(requests.length, before, name);
      return;
    }

    await until(() => requests.length > before, name + " request");
    if (expected === null) {
      await until(
        () => mock.closed.has(requests[before]) && state() === "Manual",
        name + " finished",
      );
      assert.equal(metrics().offered, prior, name);
      assert.equal(doc.getText(), left + right, name);
      return;
    }
    await until(() => metrics().offered > prior, name + " offer");
    assert.ok(!requests.at(-1).prompt.includes("<|file_sep|>"));
    await test.commit(doc);
    const insertion = expected.replace(/\r?\n/g, eol);
    assert.equal(doc.getText(), left + insertion + right, name);
    await cmd("undo");
    await until(() => doc.getText() === left + right, name + " undo");
    await cmd("editor.action.inlineSuggest.hide");
  };
}

function legacy(extension) {
  return ["0.1.0", "0.1.1"].includes(extension.packageJSON.version);
}

async function go(test) {
  const sample = samples(test);
  const { change, extension, requests } = test;
  if (extension.packageJSON.version !== "0.1.0") {
    await sample("length.go", "go", goSamples["length.go"], "items)\n}", "items");
    assert.equal(
      requests.at(-1).prompt,
      "<|fim_prefix|>package demo\nfunc F(items []int) int {\n\treturn len(<|fim_suffix|>)\n}\n\n<|fim_middle|>",
    );
    await sample(
      "block.go",
      "go",
      goSamples["block.go"],
      "work()\n}\n\nfunc extra() {\n}",
      "work()\n}",
    );
  }
  // The benchmark can also run against either released 0.1.x package.
  if (!legacy(extension)) {
    await change("multiline", "adaptive");
    await sample("adaptive.go", "go", goSamples["adaptive.go"], "s)\n\textra()", "s)");
    if (extension.packageJSON.version === require("../../package.json").version) {
      const tagged = goSamples["tagged.go"];
      // Start the transmitted prefix inside the tag, after its opening backtick.
      await change("prefixCharacters", tagged.indexOf("|") - tagged.indexOf("json:"));
      await sample("tagged.go", "go", tagged, "b\n\textra()", " b");
      assert.ok(requests.at(-1).prompt.startsWith("<|fim_prefix|>json:"));
      await change("prefixCharacters", 0);
    }
    await change("multiline", "auto");
    if (extension.packageJSON.version === require("../../package.json").version) {
      await sample("sort.go", "go", goSamples["sort.go"], "Sort(items)", "Sort");
      await sample("inline.go", "go", goSamples["inline.go"], "a + b // sum\n}", "a + b");
    }
  }
  await sample("repeat.go", "go", goSamples["repeat.go"], "drawFrame()\n}", null);

  if (!legacy(extension)) {
    await sample(
      "nested.go",
      "go",
      goSamples["nested.go"],
      "string(getBytes())",
      "string(getBytes())",
    );
    const trace = "if debug {\n\t\tlog.Start()\n\t}";

    await sample("trace.go", "go", goSamples["trace.go"], trace, trace);
  }
  const guard = "// Leave the canvas blank.\n\tif brush == 0 {\n\t\treturn\n\t}";
  await sample("guard.go", "go", goSamples["guard.go"], guard + "\n\n\t" + guard, null);
  await sample("partial.go", "go", goSamples["partial.go"], "intFrame() {\n\tdrawFrame()\n}", null);
}

async function markdown(test) {
  const sample = samples(test);
  const { change, state, requests } = test;
  await sample("off.md", "markdown", "See the |", "guide.");
  assert.equal(state(), "Markdown off");
  await change("code", false);
  await sample("length.go", "go", goSamples["length.go"], "items)");
  assert.equal(state(), "Code off");
  await change("maxTokens", 73);
  await change("multiline", "multiline");
  await change("markdown", true);
  await sample("intro.md", "markdown", "Read the |", "guide. Next sentence.", "guide.");
  assert.equal(requests.at(-1).max_tokens, 24);
  assert.equal(requests.at(-1).model, "smoke");
  if (test.extension.packageJSON.version === require("../../package.json").version) {
    await sample(
      "command.md",
      "markdown",
      "Run `go |`",
      "test ./... -count=1",
      "test ./... -count=1",
    );
    const zeros = "0".repeat(24);
    await sample("counter.md", "markdown", "The new limit is 2|", zeros, null);
    await sample("literal.md", "markdown", "Mask: `|`", zeros, zeros);

    const longFence = "outside-window\n~~~sh\n" + "# padding\n".repeat(1000) + "git |";
    await sample("script.md", "markdown", longFence, "add . && git status", "add . && git status");
    assert.ok(!requests.at(-1).prompt.includes("outside-window"));
  }
  await sample("outline.md", "markdown", "## Field notes\n\n## |", "Field notes", null);
  await sample("recap.md", "markdown", "Bring |\n\nBring a compass.", "a compass.", null);
  await sample(
    "review.md",
    "markdown",
    "Ask |",
    "Dr. Kim for details. Next.",
    "Dr. Kim for details.",
  );
  await change("markdownModel", " writer ");
  await change("markdownMaxTokens", 12);
  await sample("notes.markdown", "markdown", "## Wed|\n", "nesday\n## Thursday", "nesday");
  assert.equal(requests.at(-1).max_tokens, 12);
  assert.equal(requests.at(-1).model, "writer");
  await change("markdownModel", "   ");
  await sample("fallback.md", "markdown", "Check the |", "notes.", "notes.");
  assert.equal(requests.at(-1).model, "smoke");
  await change("markdownModel", "writer");
  await change("exclude", ["**/private.md"]);
  await sample("private.md", "markdown", "Secret: |", "private");
}

async function additionalLanguages(test) {
  const sample = samples(test);
  const { change, state, requests, extension } = test;
  await sample("before.ts", "typescript", "const n = 1 +|;", "2");
  await change("additionalLanguages", true);
  await sample("off.ts", "typescript", "const n = 1 +|;", "2");
  assert.equal(state(), "Code off");
  await change("code", true);
  await sample("notify.ts", "typescript", "  |\n\n  notify(reader);", "notify(reader);", null);
  await sample("flush.py", "python", "if ready:\n    flush()\n\n|", "if ready:\n    flush()", null);
  await sample("index.ts", "typescript", "const email = user.|;", "email;\nconst x = 2;", "email");
  assert.equal(requests.at(-1).model, "smoke");
  await sample("app.js", "javascript", "const file = path.|(p);", "basename(other)", "basename");
  await sample(
    "main.py",
    "python",
    "def f(xs):\n    |\n    return xs\n",
    "   for x in xs:\n        print(x)\n    return xs",
    "for x in xs:\n        print(x)",
  );
  await sample(
    "Demo.java",
    "java",
    "class Demo { int x = Math.|(a, b); }",
    "max(a, b);\n static int bad()",
    "max",
  );
  if (!legacy(extension)) {
    await sample(
      "join.py",
      "python",
      'def csv(values):\n    return ",".|(values)\n',
      "join(str(value) for value in values)",
      "join",
    );
  }
  await sample("view.tsx", "typescriptreact", "const title = <h1>{user.|}</h1>;", "name", "name");
  await sample("card.jsx", "javascriptreact", "const body = <p>{item.|}</p>;", "text", "text");
  await sample("before.css", "css", "a { color: |; }", "red");
  if (extension.packageJSON.version === require("../../package.json").version) {
    await change("multiline", "auto");
    await sample(
      "Twice.java",
      "java",
      "class Twice { int f(int n) { return |; } }",
      "2 * n // double it",
      "2 * n",
    );
    const callback = "values.forEach(v -> {\n            use(v);\n        });";
    await sample(
      "Items.java",
      "java",
      "class Items {\n    void run() {\n        |\n    }\n}",
      callback + "\n        extra();",
      callback,
    );
    const arrow = "x => {\n    return x * 2;\n  }";
    await sample(
      "double.js",
      "javascript",
      "const twice = xs => xs.map(|);",
      arrow + ");\nextra();",
      arrow,
    );
    await sample(
      "twice.py",
      "python",
      'def twice(n):\n    """Double n."""\n    return |\n',
      "n * 2\n\ndef extra(): pass",
      "n * 2",
    );
    await sample(
      "label.tsx",
      "typescriptreact",
      "const title = <p>|</p>;",
      "{label}</p>",
      "{label}",
    );
    const render = "item => (\n  <li>{item.name}</li>\n)";
    await sample(
      "list.tsx",
      "typescriptreact",
      "const list = items.map(|);\r\n",
      render + ");",
      render,
    );
    const closure = "|x| {\n    x + 1\n}";
    await sample(
      "map.rs",
      "rust",
      "let out = xs.iter().map(|).collect::<Vec<_>>();",
      closure + ")",
      closure,
    );
    const comprehension = "x * x\n        for x in xs\n        if x > 0";
    await sample(
      "positive.py",
      "python",
      "def squares(xs):\n    return [|]\n",
      comprehension + "]",
      comprehension,
    );
    const chain = "filter(Objects::nonNull)\n        .toList()";
    await sample("Stream.java", "java", "return items.stream().|;", chain + ";", chain);
    const rust = "fn run() { call(|)?; }";
    await sample("active.rs", "rust", rust, "item)?", "item");
    await change("exclude", ["**/*.rs"]);
    await sample("private.rs", "rust", rust, "item)?");
    await change("exclude", []);
    await change("additionalLanguages", false);
    await sample("inactive.rs", "rust", rust, "item)?");
    await change("additionalLanguages", true);
  }
  await change("genericLanguages", ["css", "markdown"]);
  await change("markdown", false);
  await sample("disabled.md", "markdown", "See |", "above.");
  await sample("styles.css", "css", "a { color: |; }", "red", "red");
  await change("exclude", ["**/skip.py"]);
  await sample("skip.py", "python", "x = |", "1");
}

async function languageModels(test) {
  const sample = samples(test);
  const { change, requests } = test;
  const routes = { go: "local:go", markdown: "local:md", typescriptreact: "tsx", css: "styles" };
  await change("languageModels", routes);
  await sample("after.go", "go", goSamples["after.go"], " b", " b");
  assert.equal(requests.at(-1).model, "local:go");
  await sample("route.md", "markdown", "Read the |", "guide.", "guide.");
  assert.equal(requests.at(-1).model, "local:md");
  assert.equal(requests.at(-1).max_tokens, 24);
  await sample("route.tsx", "typescriptreact", "const x = user.|;", "key", "key");
  assert.equal(requests.at(-1).model, "tsx");
  await sample("route.ts", "typescript", "const x = user.|;", "key", "key");
  assert.equal(requests.at(-1).model, "smoke");
  await sample("route.css", "css", "a { color: |; }", "red", "red");
  assert.equal(requests.at(-1).model, "styles");
  if (
    test.extension.packageJSON.contributes.configuration.properties["openInline.languageSettings"]
  ) {
    await change("languageSettings", {
      go: { temperature: 0, maxTokens: 80 },
      markdown: { maxTokens: 48 },
      python: { context: "compact" },
    });
    await sample("tune.md", "markdown", "Read the |", "notes.", "notes.");
    assert.equal(requests.at(-1).max_tokens, 48);
    assert.equal(requests.at(-1).model, "local:md");
    await sample("after.go", "go", goSamples["after.go"], " b", " b");
    assert.equal(requests.at(-1).temperature, 0);
    assert.equal(requests.at(-1).max_tokens, 80);
    await change("languageSettings", {});
    await sample("defaults.md", "markdown", "Read the |", "notes.", "notes.");
    assert.equal(requests.at(-1).max_tokens, 24);
  }
  if (test.extension.packageJSON.version === require("../../package.json").version) {
    await change("additionalLanguages", false);
    await sample("off.py", "python", "x = |", "1");
    assert.equal(test.state(), "Additional languages off");
    const inactive = await cmd("openInline.diagnostics");
    assert.match(inactive, /Status: Additional languages off/);
    assert.doesNotMatch(inactive, /Status: Enabled/);
    await cmd("workbench.action.closePanel");
    await sample("paused.tsx", "typescriptreact", "const x = user.|;", "key");
    assert.equal(test.state(), "Additional languages off");
    const report = await cmd("openInline.diagnostics");
    assert.match(
      report,
      /languageModels.typescriptreact is inactive.*openInline.additionalLanguages/,
    );
    assert.doesNotMatch(report, /languageModels.typescriptreact is absent/);
    await cmd("workbench.action.closePanel");
    await change("additionalLanguages", true);
    await sample("resumed.tsx", "typescriptreact", "const x = user.|;", "key", "key");
    assert.equal(requests.at(-1).model, "tsx");
  }
  await change("languageModels", {});
  await sample("after.go", "go", goSamples["after.go"], " c", " c");
  assert.equal(requests.at(-1).model, "smoke");
  await sample("restored.md", "markdown", "Save the |", "draft.", "draft.");
  assert.equal(requests.at(-1).model, "writer");
}

async function toggleLanguages(test) {
  const sample = samples(test);
  const { change, mock, requests, until } = test;
  const { editor, doc } = await test.open("pending.js", "let n = ");
  await test.focus(editor, doc.lineAt(0).range.end);
  mock.hold = true;
  mock.reply = "42";
  const pending = cmd("openInline.trigger");
  await until(() => requests.length, "pending JavaScript stream");
  await change("additionalLanguages", false);
  await until(() => mock.closed.has(requests[0]), "toggle abort");
  await pending;
  await cmd("editor.action.inlineSuggest.commit");
  assert.equal(doc.getText(), "let n = ");
  mock.hold = false;
  await sample("after.js", "javascript", "const n = 1 +|;", "2");
  await sample("after.css", "css", "a { color: |; }", "red");
  await sample("after.go", "go", goSamples["after.go"], " b", " b");
  assert.equal(requests.at(-1).max_tokens, 73);
  assert.equal(requests.at(-1).model, "smoke");
}

module.exports = { go, markdown, additionalLanguages, languageModels, toggleLanguages };
