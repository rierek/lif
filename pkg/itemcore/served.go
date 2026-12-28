package itemcore

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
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
	info, err := os.Stat(path)
	if err == nil && !info.IsDir() && info.Size() > maxServedFile {
		return fmt.Errorf("%w %q: it is larger than 10 MiB", errNotServed, filepath.Base(path))
	}
	return nil
}
