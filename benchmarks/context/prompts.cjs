// Benchmark-only prompt variants. No disk reads, model requests or editor state.
const { promptFor, windowFor } = require("../../out/fim");
const prompt = (r) =>
  `File: ${r.file}\n\n${r.left}${r.right}\n\nDescribe this file's purpose and main concepts in one short sentence.\nFile summary: This ${r.lang === "go" ? "Go file" : "document"}`;
function outline(r) {
  const full = r.left + "\n" + r.right;
  const lines = full.split("\n").map((x) => x.trimEnd());
  if (r.lang === "markdown")
    return lines
      .filter((x) => /^#{1,6} /.test(x))
      .join("\n")
      .slice(0, 480);
  const headers = lines
    .filter((x) => /^(package |import |func |type |const |var )/.test(x))
    .map((x) => x.replace(/\s*\{.*$/, "").slice(0, 115));
  const imports = (full.match(/^import \(([\s\S]*?)^\)/m)?.[1] || "")
    .trim()
    .split("\n")
    .slice(0, 5)
    .map((x) => x.trim())
    .join(" ");
  return [headers[0], imports, ...headers.slice(1)].filter(Boolean).join("\n").slice(0, 480);
}
function short(s) {
  return (s.match(/^.*?[.?!](?=\s|$)/)?.[0] || s).slice(0, 300).replace(/<\|/g, "< |");
}
function build(r, arm, brief, opts = {}) {
  const go = r.lang === "go",
    gap = windowFor(r, "responsive"),
    prefix = go ? "// " : "<!-- ",
    end = go ? "" : " -->";
  const hint =
    opts.hint ??
    (go
      ? "Complete only the missing Go code. Match the surrounding names and error handling."
      : "Fill only the gap. Preserve the document’s wording, facts and formatting.");
  const policy =
    opts.policy ??
    (go
      ? "Use idiomatic Go. Prefer the standard library and return errors to the caller."
      : "Use concise, plain English. Keep existing names and numbers. Avoid repetition.");
  const example =
    opts.example ??
    (go
      ? "func readConfig(path string) ([]byte, error) {\n\tdata, err := os.ReadFile(path)\n\tif err != nil {\n\t\treturn nil, err\n\t}\n\treturn data, nil\n}"
      : "## Release notes\n\nThe import tool now validates each row before saving. Review skipped rows in the activity log.");
  const summary = brief ? short(brief) : "",
    snippets = [];
  let extra = "";
  const attach = (name, text) => {
    if (text) snippets.push({ name, text });
  };
  if (arm === "plain") extra = hint + "\n";
  if (arm === "comment" || arm === "near") extra = prefix + hint + end + "\n";
  if (arm === "evidence" || arm === "assisted") {
    attach(go ? "sample_test.go" : "previous.md", go ? opts.test : opts.example);
    if (arm === "assisted") extra = prefix + hint + end + "\n";
  }
  if (arm === "project") attach("CONVENTIONS.md", policy);
  if (arm === "virtual") attach("TASK.md", hint);
  if (arm === "example") attach(go ? "example.go" : "example.md", example);
  if (["combo", "guided", "summary"].includes(arm)) attach("SUMMARY.md", summary);
  if (["outline", "combo"].includes(arm))
    attach(go ? "outline.go" : "outline.md", opts.outline ?? outline(r));
  if (arm === "guided") extra = prefix + hint + end + "\n";
  if (arm === "both") {
    attach("CONVENTIONS.md", policy);
    attach(go ? "example.go" : "example.md", example);
  }

  const base = promptFor(gap, "qwen", [], r.file);
  let prompt = promptFor(gap, "qwen", snippets, r.file);
  if (arm === "filename") prompt = "<|file_sep|>" + r.file + "\n" + base;
  if (arm === "empty") prompt = promptFor(gap, "qwen", [{ name: "SUMMARY.md", text: "" }], r.file);
  if (arm === "near") {
    const k = gap.left.lastIndexOf("\n") + 1;
    prompt = promptFor(
      { ...gap, left: gap.left.slice(0, k) + extra + gap.left.slice(k) },
      "qwen",
      [],
      r.file,
    );
  } else if (extra) prompt = prompt.replace("<|fim_prefix|>", () => "<|fim_prefix|>" + extra);
  return { prompt, gap, extra: prompt.length - base.length };
}
function extraPrompt(r, arm, summary) {
  const gap = windowFor(r, "responsive"),
    base = promptFor(gap, "qwen", [], r.file),
    go = r.lang === "go";
  let extra = "";
  const head = r.left.slice(0, r.left.length - gap.left.length);
  const tail = r.right.slice(gap.right.length);
  const keys = (s) =>
    new Set(
      s
        .match(/[A-Za-z_]\w{3,}/g)
        ?.filter(
          (v) =>
            ![
              "return",
              "func",
              "else",
              "true",
              "false",
              "string",
              "error",
              "const",
              "type",
              "package",
              "import",
            ].includes(v),
        ),
    );
  if (arm === "inline") extra = go ? "// " + summary + "\n" : "<!-- " + summary + " -->\n";
  if (arm === "top" || arm === "hybrid") {
    if (head.length > 0) {
      const intro = head.slice(0, 512);
      extra = intro.slice(0, intro.lastIndexOf("\n") + 1);
    }
  }
  if (arm === "related" || arm === "hybrid") {
    const query = keys(gap.left.slice(-300) + " " + gap.right.slice(0, 80));
    const ranked = (head + "\n" + tail)
      .split("\n")
      .filter(
        (x) => x.length > 9 && x.length < 160 && !gap.left.includes(x) && !gap.right.includes(x),
      )
      .map((x) => [x, [...keys(x)].filter((w) => query.has(w)).length])
      .filter((v) => v[1] >= 1)
      .sort((a, b) => b[1] - a[1]);
    const hits = [...new Set(ranked.map((x) => x[0]))]
      .filter((s) => !extra.includes(s))
      .slice(0, 3);
    if (hits.length) extra += hits.join("\n") + "\n";
  }
  if (arm === "long")
    return { gap, prompt: promptFor(windowFor(r, "extended"), "qwen", [], r.file), base };
  const prompt = promptFor({ ...gap, left: extra + gap.left }, "qwen", [], r.file);
  return { gap, prompt, base };
}

module.exports = { summaryPrompt: prompt, build, short, outline, extraPrompt };
