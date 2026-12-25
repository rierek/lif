package data

import (
	"errors"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph"
)

// A partial write landed: the TUI must not take it for a refused, stale write.
func TestWrapErrOfAPartialWriteIsNoConflict(t *testing.T) {
	err := &itemgraph.PartialWriteError{Item: &item.Item{ID: "t-1"}, Err: &itemcore.ETagMismatchError{Provided: "a", Current: "b"}}
	if got := wrapErr("t-1", err); errors.Is(got, ErrConflict) {
		t.Errorf("wrapErr = %v, want no ErrConflict", got)
	}
}
