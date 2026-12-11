package config

import (
	"gopkg.in/yaml.v3"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	dest := new(yaml.Node)
	appendNodes(dest)
	if dest.Content == nil {
		t.Fatal("expected initialized child list")
	}
	a, b := &yaml.Node{Value: "a"}, &yaml.Node{Value: "b"}
	appendNodes(dest, a)
	appendNodes(dest, b, a)
	if len(dest.Content) != 3 || dest.Content[0] != a || dest.Content[1] != b || dest.Content[2] != a {
		t.Fatal("wrong children")
	}
}
