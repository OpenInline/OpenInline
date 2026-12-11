package handler

import (
	"bytes"
	"encoding/json"
	log "github.com/sirupsen/logrus"
	"net/http/httptest"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	for _, mode := range []bool{false, true} {
		var buffer bytes.Buffer
		logger := log.New()
		logger.SetOutput(&buffer)
		logger.SetFormatter(&log.JSONFormatter{})
		h := NELViolationReportHandler{Logger: logger, ReportOnly: mode}
		body, err := json.Marshal(sampleNELReport("https://example.invalid/"))
		if err != nil {
			t.Fatal(err)
		}
		h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("POST", "/nel", bytes.NewReader(body)))
		var fields map[string]any
		if err = json.Unmarshal(buffer.Bytes(), &fields); err != nil {
			t.Fatal(err)
		}
		if fields["report_only"] != mode {
			t.Errorf("report_only=%v, want %v", fields["report_only"], mode)
		}
	}
}
