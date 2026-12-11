package dashboard

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"testing"
)

type openInlineTransport func(*http.Request) (*http.Response, error)

func (f openInlineTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestOpenInlineGap(t *testing.T) {
	c := client{config: &Config{Endpoint: "https://unused.invalid"}, client: &http.Client{Transport: openInlineTransport(func(r *http.Request) (*http.Response, error) {
		var req struct{ Query string }
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			t.Fatal(err)
		}
		flag := regexp.MustCompile(`\bcloudEnabled\b`).MatchString(req.Query)
		body := `{"data":{"runParameters":{"cloudEnabled":false}}}`
		if flag {
			body = `{"data":{"runParameters":{"cloudEnabled":true}}}`
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body))}, nil
	})}}
	v, err := c.RunParameters(context.Background(), "repo", "main")
	if err != nil || !v.CloudEnabled {
		t.Fatal("cloud enablement missing from result", err)
	}
}
