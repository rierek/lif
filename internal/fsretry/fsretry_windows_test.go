//go:build windows

package fsretry

import (
	"io/fs"
	"testing"

	"golang.org/x/sys/windows"
)

func TestDoRetriesSharingViolation(t *testing.T) {
	refused := &fs.PathError{Op: "open", Path: "x", Err: windows.ERROR_SHARING_VIOLATION}
	calls := 0
	err := Do(func() error {
		calls++
		if calls < 3 {
			return refused
		}
		return nil
	})
	if err != nil || calls != 3 {
		t.Errorf("err = %v after %d calls, want nil after 3", err, calls)
	}
}
