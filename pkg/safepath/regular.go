package safepath

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
)

// CheckRegular refuses what cannot be read as a file of at most max bytes: a
// folder, a pipe, or a device such as /dev/zero, to which a pulled link can
// lead and which never ends. A link to a plain file is fine. A missing file is
// the error of os.Stat.
func CheckRegular(path string, max int64) error {
	info, err := os.Stat(path)
	switch {
	case err != nil:
		return err
	case !info.Mode().IsRegular():
		return &fs.PathError{Op: "read", Path: path, Err: errors.New("it is no regular file")}
	case info.Size() > max:
		return &fs.PathError{Op: "read", Path: path, Err: fmt.Errorf("it is larger than %d MiB", max>>20)}
	}
	return nil
}

// ReadRegular is os.ReadFile for a file that CheckRegular accepts.
func ReadRegular(path string, max int64) ([]byte, error) {
	if err := CheckRegular(path, max); err != nil {
		return nil, err
	}
	return os.ReadFile(path)
}
