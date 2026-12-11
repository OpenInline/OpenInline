// The input is a pinned public snapshot. Never put a workspace root or full path in the label.
const { promptFor, windowFor } = require("../../out/fim");
const selected = new Set(require("./selection.json"));
const held = new Set(require("./replication.json").order);
function metadataCases(go) {
  if (go.length !== 512 || !go.every((r) => typeof r.parent === "string"))
    throw Error("Reconstruct the Go snapshot with --parent first");
  return go.map((r) => {
    const id = "g" + r.id;
    const split = selected.has(id) ? "sample" : held.has(id) ? "replication" : "remaining";
    return { ...r, id, split, lang: "go" };
  });
}
// Read only the part above the cursor. Skip license headers and build tags.
// Omit the package for incomplete declarations or unusually long headers.
function packageName(left) {
  let source = left.slice(0, 8192).trimStart();
  while (source.startsWith("//") || source.startsWith("/*")) {
    const end = source.startsWith("//") ? "\n" : "*/";
    const i = source.indexOf(end, 2);
    if (i < 0) return;
    source = source.slice(i + end.length).trimStart();
  }
  return /^package[ \t]+([\p{L}_][\p{L}\p{Nd}_]*)(?=[ \t;\r\n])/u.exec(source)?.[1];
}
function labels(r) {
  const clean = (s) => s.replace(/[^\w.-]/g, "_").slice(0, 96);
  const file = clean(r.file);
  const path = r.parent ? clean(r.parent) + "/" + file : file;
  return { file, path, pkg: packageName(r.left) };
}
function metadataPrompt(r, arm) {
  const gap = windowFor(r, "responsive");
  const base = promptFor(gap, "qwen", [], r.file);
  const { file, path, pkg } = labels(r);
  const line = "Golang " + path;
  const variant = {
    base: "",
    filename: "<|file_sep|>" + file + "\n",
    path: "<|file_sep|>" + path + "\n",
    plain: line + "\n",
    comment: "// " + line + "\n",
    package: "// " + line + (pkg ? " (package " + pkg + ")" : "") + "\n",
  }[arm];
  if (variant === undefined) throw Error("Unknown label");
  const prompt =
    arm === "filename" || arm === "path"
      ? variant + base
      : base.replace("<|fim_prefix|>", () => "<|fim_prefix|>" + variant);
  return { prompt, gap };
}
module.exports = { metadataCases, metadataPrompt, labels };
