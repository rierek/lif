// Package fserr words the errors of file operations for the clients of the server.
package fserr

import (
	"errors"
	"io/fs"
	"os"
)

// Pathless is err without the paths a file operation puts into it: they are
// absolute paths of the server, and the message reaches its clients.
func Pathless(err error) error {
	var file *fs.PathError
	if errors.As(err, &file) {
		return file.Err
	}
	var link *os.LinkError
	if errors.As(err, &link) {
		return link.Err
	}
	return err
}
