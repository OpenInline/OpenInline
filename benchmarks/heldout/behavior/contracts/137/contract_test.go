package parser

import (
	"os"
	"path/filepath"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	p := filepath.Join(t.TempDir(), "Makefile")
	if err := os.WriteFile(p, []byte("# deliberately ignored: not a rule\n\nfirst: one two\n\t@echo first\n\nsecond: first\n"), 0600); err != nil {
		t.Fatal(err)
	}
	m, err := Parse(p)
	if err != nil || len(m.Rules) != 2 || m.Rules[0].Target != "first" || len(m.Rules[0].Dependencies) != 2 || m.Rules[0].Dependencies[0] != "one" || m.Rules[0].Dependencies[1] != "two" || m.Rules[1].Target != "second" {
		t.Fatalf("unexpected rules %#v (%v)", m.Rules, err)
	}
}
