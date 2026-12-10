// Seed the workspace before startup. Creating a Go file while triggering a
// completion also schedules a context invalidation through the file watcher.
module.exports = {
  "repeat.go":
    "package demo\n" +
    "// A long file with the cursor beyond the prompt window.\n".repeat(400) +
    "func Paint() {\n\t|\n\n\tdrawFrame()\n}\n",
  "partial.go": "package demo\nfunc Pa|\n\nfunc PaintFrame() {\n\tdrawFrame()\n}\n",
  "length.go": "package demo\nfunc F(items []int) int {\n\treturn len(|)\n}\n",
  "block.go": "package demo\nfunc G() {\n\t|",
  "adaptive.go": "package demo\nfunc H(s string) int {\n\treturn len(|\n}\n",
  "after.go": "package demo\nfunc add(a,b int) int { return a +| }",
};
