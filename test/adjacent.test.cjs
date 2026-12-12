const test = require("node:test");
const assert = require("node:assert/strict");
const { completionStream, processCompletion } = require("../out/completion");

// Replay the same response as one event, one character at a time, and at every
// two-event split. Honor local stops exactly as the streaming client does.
function check(rule, left, right, raw, want, mode = "auto") {
  for (const eol of ["\n", "\r\n"]) {
    const convert = (s) => s.replaceAll("\n", eol);
    const gap = { left: convert(left), right: convert(right) };
    const input = convert(raw);
    function replay(parts) {
      const append = completionStream(gap, mode, rule);
      let received = "";
      let result;

      for (const part of parts) {
        received += part;
        result = append(part);
        assert.deepEqual(result, processCompletion(gap, received, mode, rule));
        if (result.stop) break;
      }
      assert.equal(result.text, want, rule + " " + JSON.stringify(parts));
    }
    replay([...input]);
    for (let i = 0; i <= input.length; i++) replay([input.slice(0, i), input.slice(i)]);
  }
}

const examples = {
  typescript: "if (paused) {\n    saveDraft();\n  }",
  javascript: "if (paused) {\n    saveDraft();\n  }",
  java: "if (paused) {\n    saveDraft();\n  }",
  python: "if paused:\n    saveDraft()",
  generic: "when paused\n    saveDraft()\n  end",
};

test("nested calls keep their own delimiters and discard only echoed closers", () => {
  for (const rule of ["go", "python", "java", "typescript", "javascript", "generic"]) {
    for (const extra of ["", ")", "))"]) {
      const call = 'len(read(")"))';
      check(rule, "outer(inner(", "))", call + extra, call);
      check(rule, "outer(inner(", "))", call + extra + "\nnext()", call);
    }
    for (const extra of ["", "]", "])"])
      check(rule, "print(a[", "])", "index[b[0]]" + extra, "index[b[0]]");
    check(rule, "print(a[", "])", "index[b[0]])", "index[b[0]])");
    check(rule, "outer(inner(", ")", "value))\nnext()", "value)");
    check(rule, 'outer(inner("', "))", 'value"))', 'value"');
  }
  check("python", "f(g(", "))", "a // b))", "a // b");
  check("go", "func f() {\n\t", "}", "run()\n\tlog()", "run()\n\tlog()", "multiline");
});

test("nested expressions keep their own closers without inserting a second semicolon", () => {
  for (const language of ["typescript", "java", "javascript"]) {
    for (const text of ["read(x)", "read(x);", "read(x));"]) {
      check(language, "print(", ");", text, "read(x)");
    }
    check(language, "print(", ");", "items[0];", "items[0]");
    check(language, "print(", ");", 'read(");");', 'read(");")');
  }
});

test("Go checks the body before suppressing an adjacent header or comment", () => {
  const header = "// Check the input.\n\t";
  const block = "if debug {\n\t\tlog.End()\n\t}";
  for (const comment of ["", header]) {
    const copy = comment + block;
    const right = "\n\n\t" + copy + "\n}";
    const changed = copy.replace("End", "Start");
    check("go", "\t", right, copy, "");
    check("go", "\t", right, copy + "\n\tmore()", "");
    check("go", "\t", right, changed, changed);
    check("go", "\t", right, "setup()\n\t" + changed, "setup()\n\t" + changed);
    check("go", "\t", right, "setup()\n\t" + copy + "\n\tmore()", "setup()");
    check("go", "\t", right, copy + " else {\n\t\tskip()\n\t}", copy + " else {\n\t\tskip()\n\t}");
  }
  check(
    "go",
    "\tif de",
    "\n\t" + block,
    "bug {\n\t\tlog.Start()\n\t}",
    "bug {\n\t\tlog.Start()\n\t}",
  );
  const other = header + block.replace("debug", "trace");
  check("go", "\t", "\n\tif debug {", block, block);
  check("go", "\t", "\n\t" + header + block, other, other);
  for (const next of [
    "if debug { // trace\n\t\tlog.End()\n\t}",
    "/* Records */\n\t" + block,
    block + " else {\n\t\tquiet()\n\t}",
  ]) {
    const changed = next.replace("End", "Start");
    check("go", "\t", "\n\t" + next, changed, changed);
    check("go", "\t", "\n\t" + next, changed + "\n\t" + next, changed);
    check("go", "\t", "\n\t" + next, "setup()\n\t" + next, "setup()");
  }
});

test("Markdown image and query punctuation survives event boundaries", () => {
  for (const raw of ["![status](./build.svg)", "[search](/docs?q=go)", "Ready?", "Done!"])
    check("markdown", "See ", "", raw, raw);
  check("markdown", "", "", "Done! More", "Done!");
  check("markdown", "", "", "Ready? Next", "Ready?");
  check("markdown", "See ", "", "![status](https://new.invalid)", "");
  check("markdown", "", " kg", "2.5", "2.5");
  check("markdown", "", " kg", "-5", "-5");
});

test("all rules exclude the overflow character and never split a surrogate pair", () => {
  for (const lang of ["go", "markdown", ...Object.keys(examples)]) {
    const apply = (s) => processCompletion({ left: "x = ", right: "" }, s, "auto", lang);
    const base = "a".repeat(4095);
    for (const text of [base, base + "b", base.slice(1) + "🌱"]) {
      assert.equal(apply(text).text, text);
      assert.equal(apply(text).stop, false);
    }
    assert.deepEqual(apply(base + "bc"), { text: base + "b", stop: true, reason: "limit" });
    assert.deepEqual(apply(base + "🌱"), { text: base, stop: true, reason: "limit" });
    const list = lang === "markdown";
    const afterSpacing = processCompletion(
      { left: list ? "- [" : "x =", right: "" },
      (list ? "]" : "a") + base,
      "auto",
      lang,
    );
    assert.equal(afterSpacing.text.length, 4096);
    assert.equal(afterSpacing.reason, "limit");
  }
});
for (const [rule, block] of Object.entries(examples)) {
  test(rule + " rejects adjacent copied blocks and keeps different bodies", () => {
    for (const mode of ["auto", "multiline", "adaptive"]) {
      const left = "  " + block + "\n \n  ";
      const right = "\n \n  " + block + "\n";
      check(rule, left, "\n", block, "", mode);
      check(rule, "  ", right, block, "", mode);
      check(rule, left, "\n", block + "\n\n  " + block, "", mode);
      check(rule, "  ", right, block + "\n\n  " + block, "", mode);
      check(rule, left, "\n", block + "\n  refresh()", "", mode);
      check(rule, "  ", right, block + "\n  refresh()", "", mode);
      const changed = block.replace("saveDraft", "loadDraft");
      check(rule, left, "\n", changed, changed, mode);
      check(rule, "  ", right, changed, changed, mode);
    }
  });
  test(rule + " checks the rendered line and retains new code before a copied suffix", () => {
    for (const mode of ["auto", "singleLine", "multiline", "adaptive"]) {
      check(rule, "  send(data)\n  sen", "\n", "d(data)", "", mode);
      check(rule, "  sen", "\n \n  send(data)", "d(data)", "", mode);
      check(rule, "  sen", "\n  send(data)", "d(data).flush()", "d(data).flush()", mode);
    }
    check(rule, "  ", "\n \n  send(data)\n", "save()\n  send(data)\n  later()", "save()");
    check(rule, "  send(data)\n  reset()\n  ", "", "send(data)", "send(data)");
    check(rule, "  }\n  ", "", "}", "}");
    check(rule, "    send(data)\n  ", "", "send(data)", "send(data)");
  });
}

test("Markdown compares adjacent prose, headings and lists as rendered at the cursor", () => {
  for (const line of ["Save the draft.", "## Release notes", "- [ ] Check spelling"]) {
    check("markdown", line + "\n \n", "", line, "");
    check("markdown", "", "\n \n" + line, line + "\nMore text", "");
    check("markdown", line.slice(0, 3), "\n" + line, line.slice(3), "");
  }
  check(
    "markdown",
    "## Release notes\n## ",
    "",
    "Release notes for June",
    "Release notes for June",
  );
  check("markdown", "- [ ] Verify logs\n- [ ] ", "", "Verify links", "Verify links");
  check("markdown", "Review this.\nOther notes.\n", "", "Review this.", "Review this.");
  for (const [left, right] of [
    ["Save the draft. Review tomorrow.\n\n", ""],
    ["", "\nSave the draft. Review tomorrow."],
  ]) {
    check("markdown", left, right, "Save the draft. Review tomorrow.", "");
    check("markdown", left, right, "Save the draft elsewhere.", "Save the draft elsewhere.");
  }
  check("markdown", "| OK |\n", "", "| OK |", "| OK |");
  check("markdown", "---\n", "", "---", "---");
  check("markdown", "```sh\necho ready\n", "\n```", "```", "```");
});

test("shared headers, an additional Python suite line and a JS else branch can diverge late", () => {
  const suite = "if ready:\n    notify()";
  const extended = suite + "\n    audit()";
  check("python", suite + "\n", "", extended, extended);
  check("python", "", "\n" + suite, extended, extended);
  const block = "if (ready) {\n  notify();\n}";
  const alternate = block + "\nelse {\n  retry();\n}";
  check("javascript", block + "\n", "", alternate, alternate);
  check("javascript", "", "\n" + block, alternate, alternate);
});

test("Go compares adjacent statements even when the cursor is partway through one", () => {
  for (const mode of ["auto", "multiline", "adaptive", "singleLine"]) {
    check("go", "\tflush(queue)\n\tflu", "\n}", "sh(queue)", "", mode);
    check("go", "\tflush(queue)\n\tflu", "\n}", "sh(queue).wait()", "sh(queue).wait()", mode);
  }
});

test("a suffix header after a useful statement does not discard a different body", () => {
  for (const [rule, block] of Object.entries(examples)) {
    const prefix = "prepare()\n  ";
    const changed = block.replace("saveDraft", "loadDraft");
    const comment = rule === "python" ? "# Preview" : "// Preview";
    for (const heading of ["", comment + "\n  "]) {
      const suffix = "\n  " + heading + block + "\n  finish()";
      check(rule, "  ", suffix, prefix + heading + changed, prefix + heading + changed);
      check(rule, "  ", suffix, prefix + heading + block, "prepare()");
      check(rule, "  ", suffix, prefix + heading + block + "\n  finish()", "prepare()");
    }
  }
  const suite = "if ready:\n    notify()";
  const longer = "setup()\n" + suite + "\n    audit()";
  check("python", "", "\n" + suite, longer, longer);
});

test("suffix matching compares the final branch before removing a copied block", () => {
  for (const [language, block] of [
    ["typescript", "if (ok) {\n  save();\n} else {\n  log();\n}"],
    ["java", "if (ok) {\n  save();\n}\nelse {\n  log();\n}"],
    ["python", "if ok:\n  save()\nelse:\n  log()"],
  ]) {
    const suffix = "\n" + block + "\nfinish()";
    const changed = "prepare()\n" + block.replace("log", "notify");
    check(language, "", suffix, changed, changed);
    check(language, "", suffix, "prepare()\n" + block, "prepare()");
    check(language, "", suffix, "prepare()\n" + block + "\nfinish()", "prepare()");
  }
});

test("Markdown links preserve balanced and escaped delimiters before the existing closer", () => {
  for (const path of ["docs_(new)/guide", "v1_(a_(b))", "guide\\)v2"]) {
    check("markdown", "See [help](", ")", path + ") more", path);
  }
  check("markdown", "Status [", "](guide.md)", "Open [beta]](guide.md)", "Open [beta]");
});

test("Markdown repetition waits for the last word to finish across deltas", () => {
  check("markdown", "", "", "a row a row a rowboat.", "a row a row a rowboat.");
  check("markdown", "", "", "a row a row a row", "");
  check("markdown", "", "", "a row a row a row and more", "");
});
test("long Go streams preserve each preview, then freeze at the copied suffix", () => {
  const gap = {
    left: ("\ttotal := 0\n".repeat(400) + "\t").slice(-4096),
    right: ("\n\treturn total\n}" + "\n// Next".repeat(150)).slice(0, 1024),
  };
  const append = completionStream(gap, "auto", "go");
  let raw = "";

  for (let i = 1; i <= 256; i++) {
    for (const part of ["\ttotal", " +=", " " + i, "\n"]) {
      raw += part;
      const preview = append(part);
      assert.equal(preview.stop, false);
      assert.equal(preview.text, raw.trim());
    }
  }

  const stopped = append("\treturn total\n");
  assert.deepEqual(stopped, { text: raw.trim(), stop: true, reason: "suffix" });
  assert.deepEqual(append("ignored"), stopped);
});
