// Seed the workspace before startup. Creating a Go file while triggering a
// completion also schedules a context invalidation through the file watcher.
module.exports = {
  "length.go": "package demo\nfunc F(items []int) int {\n\treturn len(|)\n}\n",
  "block.go": "package demo\nfunc G() {\n\t|",
  "after.go": "package demo\nfunc add(a,b int) int { return a +| }",
};
