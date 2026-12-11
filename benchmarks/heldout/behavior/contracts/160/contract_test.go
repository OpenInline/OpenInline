package storage

import (
	"net/http"
	"slices"
	"strings"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	s := s3Storage{region: "us-east-1", secretAccessKey: "test-only"}
	r, err := http.NewRequest("GET", "https://example.invalid/object", nil)
	if err != nil {
		t.Fatal(err)
	}
	r.Header.Set("X-Test", "yes")
	s.sign(r)
	_, after, ok := strings.Cut(r.Header.Get("Authorization"), "SignedHeaders=")
	fields, _, found := strings.Cut(after, ",")
	got := strings.Split(fields, ";")
	if !ok || !found || r.Header.Get("X-Amz-Date") == "" || !slices.Equal(got, []string{"host", "x-amz-content-sha256", "x-amz-date", "x-test"}) {
		t.Fatalf("signed headers %q", fields)
	}
}
