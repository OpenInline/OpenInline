const test = require("node:test");
const assert = require("node:assert/strict");
const { processCompletion } = require("../out/completion");

// Replay the same response as one event, one character at a time, and at every
// two-event split. Honor local stops exactly as the streaming client does.
function check(rule, left, right, raw, want, mode = "auto") {
  for (const eol of ["\n", "\r\n"]) {
    const convert = (s) => s.replaceAll("\n", eol);
    const gap = { left: convert(left), right: convert(right) };
    const input = convert(raw);
    function replay(parts) {
      let received = "",
        result;
      for (const part of parts) {
        received += part;
        result = processCompletion(gap, received, mode, rule);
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
