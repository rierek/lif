package safepath

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
)

// NoLinkOut refuses path, below the folder root, when root is a link or a link
// on the way from root to path leads out of root. So does a link with an
// absolute target. A path with nothing there yet is fine.
//
// The check comes before the use: who changes the folder in between gets past it.
func NoLinkOut(root, path string) error {
	if info, err := os.Lstat(root); err == nil && info.Mode()&fs.ModeSymlink != 0 {
		return fmt.Errorf("%q is a link", filepath.Base(root))
	}
	rel, err := filepath.Rel(root, path)
	if err != nil {
		return err
	}
	dir, err := os.OpenRoot(root)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer dir.Close()
	if _, err := dir.Stat(rel); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("%q cannot be used, or is a link out of %q: %w", filepath.ToSlash(rel), filepath.Base(root), err)
	}
	return nil
}
