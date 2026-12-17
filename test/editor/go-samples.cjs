// Seed the workspace before startup. Creating a Go file while triggering a
// completion also schedules a context invalidation through the file watcher.
module.exports = {
  "portions.go": 'package demo\nimport "strings"\nvar matched = strings.Has|',
  "hybrid.go": "package demo\nfunc report() {\n\t|\n}\n",
  "method-set.go": "package demo\n\ntype Sensor struct{}|\n",
  "member.go": "package demo\nfunc read(){\n\tscanner|",
  "finished.go": "package demo\n\nfunc finished() {}|",
  "sort.go": 'package demo\nimport "slices"\nfunc order(values []int) { slices.|(values) }\n',
  "inline.go": "package demo\nfunc SumInline(a,b int) int { return | }\n",
  "label.go": "package demo\n\nfunc Label(v Row) string {\n\treturn v|\n}\n",
  "types.go": "package demo\n\ntype Row struct { Name string }\n|",
  "nested.go": "package demo\nfunc f(){\n\tprintln(len(|))\n}",
  "trace.go": "package demo\nfunc f(){\n\t|\n\tif debug {\n\t\tlog.End()\n\t}\n}",
  "repeat.go":
    "package demo\n" +
    "// A long file with the cursor beyond the prompt window.\n".repeat(400) +
    "func Paint() {\n\t|\n\n\tdrawFrame()\n}\n",
  "partial.go": "package demo\nfunc Pa|\n\nfunc PaintFrame() {\n\tdrawFrame()\n}\n",
  "guard.go":
    "package demo\nfunc draw(brush int) {\n\t// Leave the canvas blank.\n\tif brush == 0 {\n\t\treturn\n\t}\n\n\t|\n\tpaint(brush)\n}\n",
  "bounds.go": "package demo\nfunc valueAt(xs []int, i int) int {\n\t|\n\treturn xs[i]\n}\n",
  "length.go": "package demo\nfunc F(items []int) int {\n\treturn len(|)\n}\n",
  "block.go": "package demo\nfunc G() {\n\t|",
  "adaptive.go": "package demo\nfunc H(s string) int {\n\treturn len(|\n}\n",
  "tagged.go":
    'package demo\n\ntype Item struct { ID int `json:"id"` }\n\nfunc Sum(a, b int) int {\n\treturn a +|\n}\n',
  "after.go": "package demo\nfunc add(a,b int) int { return a +| }",
  "guided.go": "package demo\nfunc add(a, b int) int {\n\treturn a +|",
  "guided-guard.go":
    "package demo\nfunc tiles(n int) int {\n\tif n == 1 {\n\t\treturn 2\n\t}\n\n\t|",
};
