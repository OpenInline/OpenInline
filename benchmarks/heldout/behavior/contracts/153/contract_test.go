package list

import (
	iaas "github.com/stackitcloud/stackit-sdk-go/services/iaas/v2api"
	"strconv"
	"strings"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	for _, usage := range []int64{1, 2} {
		row := quotaRow("disk", iaas.Quota{Limit: 8, Usage: usage})
		if len(row) != 4 || row[0] != "disk" || row[1] != "8" || row[2] != strconv.FormatInt(usage, 10) {
			t.Fatalf("wrong quota columns: %#v", row)
		}
		s, ok := row[3].(string)
		amount, percent := strings.CutSuffix(s, "%")
		n, err := strconv.ParseFloat(strings.TrimSpace(amount), 64)
		if !ok || !percent || err != nil || n != 100*float64(usage)/8 {
			t.Fatalf("wrong utilization: %#v", row[3])
		}
	}
}
