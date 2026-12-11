// Extract same-file Go declarations for the benchmark. Only gap-removed input
// reaches the parser. Offsets and limits below are in UTF-8 bytes.
package main

import (
	"encoding/json"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"strings"
)

type input struct {
	Left, Right    string
	Prefix, Suffix int
}
type facts struct {
	Signature, Receiver, Types []string
}

func receiver(f *ast.FuncDecl) string {
	if f.Recv == nil || len(f.Recv.List) == 0 {
		return ""
	}
	var t ast.Expr = f.Recv.List[0].Type
	for {
		switch x := t.(type) {
		case *ast.StarExpr:
			t = x.X
		case *ast.IndexExpr:
			t = x.X
		case *ast.IndexListExpr:
			t = x.X
		case *ast.Ident:
			return x.Name
		default:
			return ""
		}
	}
}
func extract(r input) facts {
	var out facts
	const hole = "__gap__"
	src := r.Left + hole + r.Right
	fs := token.NewFileSet()
	// The unfinished expression at the cursor can cause a recoverable parse error.
	file, _ := parser.ParseFile(fs, "gap.go", src, parser.SkipObjectResolution|parser.AllErrors)
	if file == nil {
		return out
	}
	offset := func(p token.Pos) int { return fs.PositionFor(p, false).Offset }
	left := len(r.Left)
	outside := func(a, b int) bool {
		return a >= 0 && a < b && b <= len(src) && (b <= left-r.Prefix || a >= left+len(hole)+r.Suffix)
	}
	var active *ast.FuncDecl
	for _, d := range file.Decls {
		f, ok := d.(*ast.FuncDecl)
		if ok && f.Body != nil && offset(f.Body.Lbrace) < left && offset(f.Body.End()) > left {
			active = f
			break
		}
	}
	if active == nil {
		return out
	}
	signature := func(f *ast.FuncDecl) string {
		if f.Body == nil {
			return ""
		}
		a, b := offset(f.Pos()), offset(f.Body.Lbrace)
		if !outside(a, b) || b-a > 320 {
			return ""
		}
		return strings.TrimSpace(src[a:b])
	}
	if s := signature(active); s != "" {
		out.Signature = []string{s}
	}
	recv := receiver(active)
	names := map[string]bool{}
	for _, fields := range []*ast.FieldList{active.Type.Params, active.Type.Results} {
		if fields == nil {
			continue
		}
		for _, field := range fields.List {
			ast.Inspect(field.Type, func(n ast.Node) bool {
				switch x := n.(type) {
				case *ast.SelectorExpr:
					return false
				case *ast.Ident:
					names[x.Name] = true
				}
				return true
			})
		}
	}
	for _, decl := range file.Decls {
		switch d := decl.(type) {
		case *ast.GenDecl:
			if d.Tok != token.TYPE {
				continue
			}
			for _, spec := range d.Specs {
				t, ok := spec.(*ast.TypeSpec)
				if !ok {
					continue
				}
				a, b := offset(t.Pos()), offset(t.End())
				if !outside(a, b) || b-a > 700 {
					continue
				}
				text := "type " + src[a:b]
				if t.Name.Name == recv {
					out.Receiver = append([]string{text}, out.Receiver...)
				} else if names[t.Name.Name] {
					out.Types = append(out.Types, text)
				}
			}
		case *ast.FuncDecl:
			if d != active && recv != "" && receiver(d) == recv {
				if s := signature(d); s != "" {
					out.Receiver = append(out.Receiver, s)
				}
			}
		}
	}
	return out
}
func main() {
	var rows []input
	if err := json.NewDecoder(os.Stdin).Decode(&rows); err != nil {
		panic(err)
	}
	result := make([]facts, len(rows))
	for i, r := range rows {
		result[i] = extract(r)
	}
	if err := json.NewEncoder(os.Stdout).Encode(result); err != nil {
		panic(err)
	}
}
