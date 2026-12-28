package safepath

import (
	"errors"
	"fmt"
	"io"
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
		return &fs.PathError{Op: "read", Path: path, Err: tooLarge(max)}
	}
	return nil
}

// tooLarge is the error for a file of more bytes than it names.
type tooLarge int64

func (max tooLarge) Error() string {
	if max < 1<<20 {
		return fmt.Sprintf("it is larger than %d bytes", int64(max))
	}
	return fmt.Sprintf("it is larger than %d MiB", max>>20)
}

// ReadRegular is os.ReadFile for a file that CheckRegular accepts.
func ReadRegular(path string, max int64) ([]byte, error) {
	if err := CheckRegular(path, max); err != nil {
		return nil, err
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(LimitReader(f, max))
	if err != nil {
		return nil, &fs.PathError{Op: "read", Path: path, Err: err}
	}
	return data, nil
}

// LimitReader is io.LimitReader that ends with an error when r has more than max
// bytes. The size of a file is no limit: some files of /proc report 0 bytes and
// give gigabytes.
func LimitReader(r io.Reader, max int64) io.Reader { return &limited{r: r, left: max, max: max} }

type limited struct {
	r         io.Reader
	left, max int64
}

func (l *limited) Read(p []byte) (int, error) {
	n, err := l.r.Read(p)
	if l.left -= int64(n); l.left < 0 {
		return 0, tooLarge(l.max)
	}
	return n, err
}
