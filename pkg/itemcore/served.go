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
	MaxFile       = 100 << 20
	maxServedFile = 10 << 20
)

// errNotServed is the error for an item file that a server leaves out.
var errNotServed = errors.New("lif-serve leaves out")

// SetServed tells the Core, before Load, that it works for a server. A pull can
// bring files that the person at this computer has not looked at.
func (c *Core) SetServed() { c.served = true }

func (c *Core) maxBytes() int64 {
	if c.served {
		return maxServedFile
	}
	return MaxFile
}

// checkFile refuses the item file at path, below the store folder root, when it
// must not be read or written. A path with nothing there yet is fine.
func (c *Core) checkFile(root, path string) error {
	if err := c.checkLinks(root, path); err != nil {
		return err
	}
	if !c.served {
		if err := checkRegular(path, c.maxBytes()); err != nil {
			return fmt.Errorf("%q: %w", filepath.Base(path), err)
		}
		return nil
	}
	return leftOut(path, checkRegular(path, c.maxBytes()))
}

// checkLinks refuses a path that a link leads out of the store folder root, for
// a server only.
func (c *Core) checkLinks(root, path string) error {
	if !c.served {
		return nil
	}
	// The owner may have made the store folder a link. That of a worktree comes
	// from a branch.
	if root != c.root {
		if err := safepath.NoLinkOut(filepath.Dir(root), root); err != nil {
			return leftOut(path, err)
		}
	}
	return leftOut(path, safepath.NoLinkOut(root, path))
}

// leftOut names the file that a server leaves out for err, nil without one.
func leftOut(path string, err error) error {
	if err == nil {
		return nil
	}
	return fmt.Errorf("%w %q: %w", errNotServed, filepath.Base(path), err)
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
	if err := c.checkFile(c.root, from); err != nil {
		return err
	}
	if err := c.checkLinks(c.root, to); err != nil {
		return err
	}
	return os.Rename(from, to)
}
