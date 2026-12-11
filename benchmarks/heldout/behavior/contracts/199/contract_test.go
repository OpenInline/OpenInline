package utils

import (
	"net/http"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	for _, tc := range []struct {
		accept string
		want   bool
	}{{"", false}, {"text/plain", false}, {"application/json", true}, {"TEXT/PLAIN, Application/JSON; q=0.9", true}} {
		r := &http.Request{Header: make(http.Header)}
		r.Header.Set("Accept", tc.accept)
		r.Header.Set("Content-Type", "application/json")
		if AcceptsJSON(r) != tc.want {
			t.Errorf("Accept %q", tc.accept)
		}
	}
}
