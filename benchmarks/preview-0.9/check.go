// Parse and type-check synthetic sources only. No generated code runs.
package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"go/types"
	"os"
	"strings"
)

type row struct{ Left, Right, Text, Sibling, Answer, ID string }

func expr(e ast.Expr) string {
	switch v := e.(type) {
	case *ast.Ident:
		return v.Name
	case *ast.ParenExpr:
		return expr(v.X)
	case *ast.SelectorExpr:
		return expr(v.X) + "." + v.Sel.Name
	case *ast.CallExpr:
		if v.Ellipsis.IsValid() {
			return "?"
		}
		args := []string{}
		for _, a := range v.Args {
			args = append(args, expr(a))
		}
		return expr(v.Fun) + "(" + strings.Join(args, ",") + ")"
	}
	return "?"
}

func grade(r row, insertion string) (string, string) {
	set := token.NewFileSet()
	sibling, err := parser.ParseFile(set, "types.go", r.Sibling, parser.SkipObjectResolution)
	if err != nil {
		panic(err)
	}
	handler, err := parser.ParseFile(set, "handlers.go", r.Left+insertion+r.Right, parser.SkipObjectResolution)
	if err != nil {
		return "syntax", ""
	}
	cfg := types.Config{GoVersion: "go1.22"}
	if _, err = cfg.Check("sample", set, []*ast.File{sibling, handler}, nil); err != nil {
		return "type", ""
	}
	var value string
	for _, d := range handler.Decls {
		f, ok := d.(*ast.FuncDecl)
		if !ok || f.Name.Name != "Read" || f.Body == nil || len(f.Body.List) != 1 {
			continue
		}
		ret, ok := f.Body.List[0].(*ast.ReturnStmt)
		if ok && len(ret.Results) == 1 {
			value = expr(ret.Results[0])
		}
	}
	return "typed", value
}

func main() {
	in := bufio.NewScanner(os.Stdin)
	in.Buffer(nil, 1024*1024)
	for in.Scan() {
		var x row
		if err := json.Unmarshal(in.Bytes(), &x); err != nil {
			panic(err)
		}
		status, target := grade(x, x.Answer)
		if status != "typed" || target == "" || strings.Contains(target, "?") {
			panic(x.ID + " invalid reference " + status)
		}
		verdict, candidate := grade(x, x.Text)
		if strings.TrimSpace(x.Text) == "" {
			verdict = "empty"
		} else if verdict == "typed" && candidate == target {
			verdict = "match"
		}
		fmt.Println(verdict)
	}
	if err := in.Err(); err != nil {
		panic(err)
	}
}
