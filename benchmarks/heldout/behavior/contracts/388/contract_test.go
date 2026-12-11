package handler

import (
	"encoding/json"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	var r ReportAPIReports
	if err := json.Unmarshal([]byte(`{"reports":[{"type":"csp-violation","body":{"blockedURL":"https://deny.example/a","documentURL":"https://doc.example/"}}]}`), &r); err != nil {
		t.Fatal(err)
	}
	h := ReportAPIViolationReportHandler{BlockedDomains: []string{"deny.example"}}
	reason, err := h.validateViolationWithReason(r)
	if reason != "blocked_domain" || err == nil {
		t.Fatalf("got %q %v", reason, err)
	}
	h.BlockedDomains = nil
	if reason, err = h.validateViolationWithReason(r); reason != "" || err != nil {
		t.Errorf("unblocked report: %q %v", reason, err)
	}
}
