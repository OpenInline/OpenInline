package util

import (
	k3d "github.com/k3d-io/k3d/v5/pkg/types"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	n := []*k3d.Node{{Name: "a"}, {Name: "b"}}
	for _, f := range [][]string{{"all"}, {"all", "server:0"}} {
		out, err := FilterNodes(n, f)
		if err != nil || len(out) != 2 || out[0] != n[0] || out[1] != n[1] {
			t.Fatal("all must preserve input nodes and order")
		}
	}
}
