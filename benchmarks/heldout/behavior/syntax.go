// Read JSON lines and compare Go tokens or generate a gap-local negative control.
package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"go/ast"
	"go/parser"
	"go/scanner"
	"go/token"
	"os"
	"slices"
	"strings"
)

type Request struct{ Left, Right, Answer, Text string }
type Result struct {
	Same             bool
	Mutant, Function string
}

func tokens(src string) []string {
	var s scanner.Scanner
	f := token.NewFileSet().AddFile("", -1, len(src))
	s.Init(f, []byte(src), nil, scanner.ScanComments)
	var out []string
	for {
		_, t, l := s.Scan()
		if t == token.EOF {
			break
		}
		if t == token.COMMENT && !strings.HasPrefix(l, "//go:") && !strings.HasPrefix(l, "//line") && !strings.HasPrefix(l, "/*line") && !strings.HasPrefix(l, "// +build") && !strings.HasPrefix(l, "//export") {
			continue
		}
		out = append(out, fmt.Sprint(t), l)
	}
	return out
}

func inspect(r Request) Result {
	src := r.Left + r.Answer + r.Right
	ans := Result{Same: slices.Equal(tokens(src), tokens(r.Left+r.Text+r.Right)) && !strings.Contains(src, `"C"`)}
	fs := token.NewFileSet()
	file, err := parser.ParseFile(fs, "file.go", src, parser.SkipObjectResolution)
	if err != nil {
		return ans
	}
	start, end := len(r.Left), len(r.Left)+len(r.Answer)
	off := func(p token.Pos) int { return fs.PositionFor(p, false).Offset }
	// A panic at the first overlapping statement is a reachability control.
	// Choose a statement in a block, avoiding if headers and other expression contexts.
	pos := -1
	ast.Inspect(file, func(n ast.Node) bool {
		if n == nil || off(n.End()) <= start || off(n.Pos()) >= end {
			return false
		}
		switch v := n.(type) {
		case *ast.FuncDecl:
			ans.Function = v.Name.Name
		case *ast.BlockStmt:
			for _, stmt := range v.List {
				if off(stmt.End()) > start && off(stmt.Pos()) < end && (pos < 0 || off(stmt.Pos()) <= start) {
					pos = off(stmt.Pos())
					break
				}
			}
		}
		return true
	})
	if pos >= 0 {
		ans.Mutant = src[:pos] + `panic("openinline reachability control"); ` + src[pos:]
	}
	return ans
}
func main() {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 65536), 16<<20)
	enc := json.NewEncoder(os.Stdout)
	for scanner.Scan() {
		var r Request
		if err := json.Unmarshal(scanner.Bytes(), &r); err != nil {
			panic(err)
		}
		if err := enc.Encode(inspect(r)); err != nil {
			panic(err)
		}
	}
	if err := scanner.Err(); err != nil {
		panic(err)
	}
}
