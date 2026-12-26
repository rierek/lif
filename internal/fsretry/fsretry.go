// Package fsretry repeats a file operation that Windows refuses only because
// another process has the file open or is renaming it. Go opens files there
// without FILE_SHARE_DELETE, so a read or a rename that overlaps another
// process's rename of the same file fails with a sharing violation, which
// goes away within milliseconds. On other systems Do runs the operation once.
package fsretry

import "time"

// timeout bounds how long Do keeps repeating a refused operation, and
// interval is the pause between two attempts.
const (
	timeout  = 2 * time.Second
	interval = 5 * time.Millisecond
)

// Do runs op and, while it fails with a refusal that is worth repeating,
// runs it again for up to timeout. It returns the error of the last attempt.
func Do(op func() error) error {
	err := op()
	if !retryable(err) {
		return err
	}
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		time.Sleep(interval)
		if err = op(); !retryable(err) {
			return err
		}
	}
	return err
}
