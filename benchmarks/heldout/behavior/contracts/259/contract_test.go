package eval

import (
	"errors"
	"testing"
	"testing/synctest"

	"github.com/genshinsim/gcsim/pkg/core/action"
)

// Work arrives on an unbuffered channel. A waiting sender must be released
// before Exit closes the channel; an idle channel must never delay shutdown.
func TestOpenInlineGap(t *testing.T) {
	for _, pending := range []bool{false, true} {
		synctest.Test(t, func(t *testing.T) {
			cause := errors.New("original evaluator error")
			e := Eval{next: make(chan bool), work: make(chan *action.Eval), err: cause}
			var delivered bool
			if pending {
				go func() { defer func() { recover() }(); e.work <- nil; delivered = true }()
				synctest.Wait()
			}
			done := make(chan error, 1)
			go func() {
				defer func() {
					if recover() != nil {
						done <- errors.New("Exit panicked")
					}
				}()
				done <- e.Exit()
			}()
			synctest.Wait()
			select {
			case err := <-done:
				if !errors.Is(err, cause) || !e.isTerminated {
					t.Error("Exit lost evaluator state")
				}
				if pending && !delivered {
					t.Error("Exit returned without receiving pending work")
					// Release a sender left behind by a broken implementation.
					select {
					case <-e.work:
					default:
					}
				}
			default:
				close(e.work)
				t.Error("Exit blocked on an open work channel")
			}
		})
	}
}
