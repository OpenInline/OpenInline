const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const manifest = require("../package.json");
test("README installation, commands and settings match the extension manifest", () => {
  const readme = fs.readFileSync("README.md", "utf8");
  const id = manifest.publisher + "." + manifest.name;
  assert.ok(readme.includes("https://marketplace.visualstudio.com/items?itemName=" + id));
  assert.ok(readme.includes("code --install-extension " + id + " --pre-release"));
  assert.equal(manifest.homepage, "https://docs.openinline.dev/");
  assert.ok(readme.includes('href="' + manifest.homepage + '"'));
  const commands = new Set(manifest.contributes.commands.map((c) => c.title));
  for (const [, title] of readme.matchAll(/\*\*OpenInline: ([^*]+)\*\*/g))
    assert.ok(commands.has(title), title);
  for (const [name] of readme.matchAll(/openInline\.\w+/g))
    assert.ok(manifest.contributes.configuration.properties[name], name);
});

test("documentation links resolve to local files and headings", () => {
  const repo = new URL(manifest.repository.url).pathname.replace(/\.git$/, "");
  const raw = "https://raw.githubusercontent.com" + repo + "/main/";
  for (const file of [
    "README.md",
    "CHANGELOG.md",
    "SECURITY.md",
    "PRIVACY.md",
    "CONTRIBUTING.md",
    "RELEASING.md",
    "benchmarks/README.md",
    "benchmarks/preview-0.5/README.md",
    "benchmarks/preview-0.6/README.md",
    "benchmarks/go-fim/README.md",
    "benchmarks/go-functional/README.md",
    "benchmarks/go-functional/results.md",
    "benchmarks/heldout/behavior/README.md",
    "benchmarks/heldout/behavior/model-comparison.md",
    "benchmarks/languages/README.md",
    "benchmarks/markdown/README.md",
    "benchmarks/markdown/round2.md",
    "benchmarks/markdown/qwen7.md",
    "benchmarks/markdown/switching.md",
    "benchmarks/markdown/stopping.md",
  ]) {
    const source = fs.readFileSync(file, "utf8");
    const targets = [
      ...Array.from(source.matchAll(/\]\(([^)]+)\)/g), (m) => m[1]),
      ...Array.from(
        source.matchAll(/<(?:a|img|source)\b[^>]*\b(?:href|src|srcset)="([^"]+)"/g),
        (m) => m[1],
      ),
    ];
    for (const link of targets) {
      if (link.toLowerCase().startsWith(raw.toLowerCase())) {
        assert.ok(fs.statSync(link.slice(raw.length)).isFile(), link);
        continue;
      }
      if (link.startsWith("https://")) continue;
      const [relative, anchor] = link.split("#");
      const target = relative ? path.join(path.dirname(file), relative) : file;
      const stat = fs.statSync(target);
      assert.ok(stat.isFile() || (!anchor && stat.isDirectory()), target);
      if (anchor) {
        const headings = fs.readFileSync(target, "utf8").matchAll(/^#+ (.+)$/gm);
        const ids = Array.from(headings, ([, title]) =>
          title
            .toLowerCase()
            .replace(/[^a-z0-9 _-]/g, "")
            .replaceAll(" ", "-"),
        );
        assert.ok(ids.includes(anchor), file + " links to missing heading " + link);
      }
    }
  }
});
