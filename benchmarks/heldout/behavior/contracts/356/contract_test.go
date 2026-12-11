package test

import (
	"io"
	"os"
	"strings"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	const key = "OPENINLINE_TEST_SWITCH"
	for _, v := range []string{"true", "false", "bad"} {
		t.Setenv(key, v)
		f, err := os.CreateTemp(t.TempDir(), "diagnostic")
		if err != nil {
			t.Fatal(err)
		}
		old := os.Stderr
		os.Stderr = f
		var got bool
		func() { defer func() { os.Stderr = old }(); got = getBoolVar(key, true) }()
		if got != (v != "false") {
			t.Fatalf("wrong value for %q", v)
		}
		if _, err = f.Seek(0, 0); err != nil {
			t.Fatal(err)
		}
		b, err := io.ReadAll(f)
		f.Close()
		if err != nil {
			t.Fatal(err)
		}
		if v == "bad" && !strings.Contains(string(b), key) {
			t.Fatal("missing stderr diagnostic")
		}
		if v != "bad" && len(b) > 0 {
			t.Fatal("unexpected stderr diagnostic")
		}
	}
}
