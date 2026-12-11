package urlscan

import (
	hq "github.com/hueristiq/hq-go-http"
	"github.com/hueristiq/xurlfind3r/pkg/xurlfind3r/sources"
	"io"
	"net/http"
	"strings"
	"testing"
)

type pageTransport func(*http.Request) (*http.Response, error)

func (f pageTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestOpenInlineGap(t *testing.T) {
	calls := 0
	cfg := *hq.DefaultSingleClientConfiguration
	cfg.Client = &http.Client{Transport: pageTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		body := `{"status":200,"total":3,"has_more":false,"results":[]}`
		if calls == 1 {
			body = `{"status":200,"total":3,"has_more":true,"results":[]}`
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
	})}
	prev := hq.DefaultClient
	c, err := hq.NewClient(&cfg)
	if err != nil {
		t.Fatal(err)
	}
	hq.DefaultClient = c
	defer func() { hq.DefaultClient = prev }()
	for range new(Source).Run("example.invalid", &sources.Configuration{}) {
		t.Error("unexpected result for an empty page")
	}
	if calls != 1 {
		t.Errorf("requested %d pages after empty page", calls)
	}
}
