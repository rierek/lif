package itemcore

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/rierek/lif/pkg/safepath"
)

// maxServedFile bounds an item file for a server, which keeps every item in
// memory for as long as it runs.
const maxServedFile = 10 << 20

// errNotServed is the error for an item file that a server leaves out.
var errNotServed = errors.New("lif-serve leaves out")

// SetServed tells the Core, before Load, that it works for a server. A pull can
// bring files that the person at this computer has not looked at.
func (c *Core) SetServed() { c.served = true }

// checkServed refuses the file at path, below the store folder root, when a
// server must not use it.
func (c *Core) checkServed(root, path string) error {
	if !c.served {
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
	if err != nil {
		return fmt.Errorf("%w %q: %w", errNotServed, filepath.Base(path), err)
	}
	info, err := os.Stat(path)
	if err == nil && !info.IsDir() && info.Size() > maxServedFile {
		return fmt.Errorf("%w %q: it is larger than 10 MiB", errNotServed, filepath.Base(path))
	}
	return nil
}

// moveFile renames the item file from to to, both below the store folder.
func (c *Core) moveFile(from, to string) error {
	for _, path := range []string{from, to} {
		if err := c.checkServed(c.root, path); err != nil {
			return err
		}
	}
	return os.Rename(from, to)
}
