package claude

import (
	"github.com/gollem-dev/gollem"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	for _, h := range []*gollem.History{nil, {}} {
		msgs, err := ToMessages(h)
		if err != nil || msgs == nil || len(msgs) != 0 {
			t.Fatal("empty history should produce an empty message array")
		}
	}
}
