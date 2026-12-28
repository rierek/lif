package itemcore

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/rierek/lif/pkg/safepath"
)

// The most bytes of an item file. A server keeps every item in memory for as
// long as it runs.
const (
	maxFile       = 100 << 20
	maxServedFile = 10 << 20
)

// errNotServed is the error for an item file that a server leaves out.
var errNotServed = errors.New("lif-serve leaves out")

// SetServed tells the Core, before Load, that it works for a server. A pull can
// bring files that the person at this computer has not looked at.
func (c *Core) SetServed() { c.served = true }

// checkFile refuses the item file at path, below the store folder root, when it
// must not be read or written. A server also follows no link out of the store. A
// path with nothing there yet is fine.
func (c *Core) checkFile(root, path string) error {
	if !c.served {
		if err := checkRegular(path, maxFile); err != nil {
			return fmt.Errorf("%q: %w", filepath.Base(path), err)
		}
		return nil
	}
	// The owner may have made the store folder a link. That of a worktree comes
	// from a branch.
	var err error
	if root != c.root {
		err = safepath.NoLinkOut(filepath.Dir(root), root)
	}
	if err == nil {
		err = safepath.NoLinkOut(root, path)
	}
	if err == nil {
		err = checkRegular(path, maxServedFile)
	}
	if err != nil {
		return fmt.Errorf("%w %q: %w", errNotServed, filepath.Base(path), err)
	}
	return nil
}

func checkRegular(path string, max int64) error {
	err := safepath.CheckRegular(path, max)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	var reason *fs.PathError // the caller names the file
	if errors.As(err, &reason) {
		return reason.Err
	}
	return err
}

// moveFile renames the item file from to to, both below the store folder.
func (c *Core) moveFile(from, to string) error {
	for _, path := range []string{from, to} {
		if err := c.checkFile(c.root, path); err != nil {
			return err
		}
	}
	return os.Rename(from, to)
}
