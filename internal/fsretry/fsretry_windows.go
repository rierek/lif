//go:build windows

package fsretry

import (
	"errors"

	"golang.org/x/sys/windows"
)

// retryable reports whether err is a sharing violation.
func retryable(err error) bool {
	return errors.Is(err, windows.ERROR_SHARING_VIOLATION)
}
