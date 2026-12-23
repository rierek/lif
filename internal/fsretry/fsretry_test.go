package fsretry

import (
	"errors"
	"io/fs"
	"testing"
)

func TestDoDoesNotRetryOtherResults(t *testing.T) {
	for name, want := range map[string]error{
		"success":     nil,
		"other error": errors.New("boom"),
		"not exist":   &fs.PathError{Op: "open", Path: "x", Err: fs.ErrNotExist},
	} {
		t.Run(name, func(t *testing.T) {
			calls := 0
			err := Do(func() error { calls++; return want })
			if err != want || calls != 1 {
				t.Errorf("err = %v after %d calls, want %v after 1", err, calls, want)
			}
		})
	}
}
