package itemcore

import (
	"cmp"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/rierek/lif/pkg/item"
)

// UnreadableFile is an item file that is there and could not be read. The store
// goes on showing the item's last known state, if it had one.
type UnreadableFile struct {
	// File is the path relative to its store.
	File string
	// Worktree names the worktree that holds the file, "" for the main store.
	Worktree string
	// ID is the one the file name gives.
	ID     string
	Reason string
	// ConflictLine is the line of the first Git conflict marker, 0 without one.
	ConflictLine int

	worktreePath string
}

// noteReadLocked records the outcome err of reading the item file at path, in
// the main store or in that of the worktree at worktreePath. A file that is gone
// or read again leaves the record. The next fanOut tells subscribers of a
// change. Must be called with c.mu held for writing.
func (c *Core) noteReadLocked(path, worktreePath string, err error) {
	old, had := c.unreadableFiles[path]
	if err == nil || errors.Is(err, fs.ErrNotExist) {
		if had {
			delete(c.unreadableFiles, path)
			c.problemGen.Add(1)
		}
		return
	}
	root, worktree := c.root, ""
	if worktreePath != "" {
		root, worktree = c.worktreeItemsDir(worktreePath), filepath.Base(worktreePath)
	}
	name, relErr := filepath.Rel(root, path)
	if relErr != nil {
		name = filepath.Base(path)
	}
	reason, line := readFailure(path, err)
	id, _ := item.ParseFilename(filepath.Base(path))
	f := UnreadableFile{File: name, Worktree: worktree, ID: id, Reason: reason.Error(), ConflictLine: line, worktreePath: worktreePath}
	if had && old == f {
		return
	}
	c.unreadableFiles[path] = f
	c.problemGen.Add(1)
}

// forgetUnreadableLocked drops the record of every file of one store: the main
// store for "", else that of a worktree. Must be called with c.mu held for
// writing.
func (c *Core) forgetUnreadableLocked(worktreePath string) {
	for path, f := range c.unreadableFiles {
		if f.worktreePath == worktreePath {
			delete(c.unreadableFiles, path)
			c.problemGen.Add(1)
		}
	}
}

// UnreadableFiles returns the item files the last read of them failed on,
// ordered by worktree and file. A file removed since is left out.
func (c *Core) UnreadableFiles() []UnreadableFile {
	c.mu.RLock()
	defer c.mu.RUnlock()
	var out []UnreadableFile
	for path, f := range c.unreadableFiles {
		if c.fileExists(path) {
			out = append(out, f)
		}
	}
	slices.SortFunc(out, func(a, b UnreadableFile) int {
		return cmp.Or(strings.Compare(a.Worktree, b.Worktree), strings.Compare(a.File, b.File))
	})
	return out
}

// noteDuplicateLocked keeps duplicates[id] equal to the main-store files that
// carry id, out of those recorded for it, the item's own file and the file rel
// that was just read; "" for none. The next fanOut tells subscribers of a
// change. Must be called with c.mu held for writing.
func (c *Core) noteDuplicateLocked(id, rel string) {
	known, main := c.duplicates[id], c.mainPaths[id]
	if len(known) == 0 && (rel == "" || main == "" || rel == main) {
		return
	}
	var files []string
	var seen []os.FileInfo
	for _, path := range append(slices.Clone(known), main, rel) {
		if path == "" || slices.Contains(files, path) {
			continue
		}
		info, err := os.Stat(filepath.Join(c.root, path))
		// One file under two names, as after a change of case on a disk that
		// ignores it, is no duplicate.
		if err != nil || slices.ContainsFunc(seen, func(o os.FileInfo) bool { return os.SameFile(o, info) }) {
			continue
		}
		files, seen = append(files, path), append(seen, info)
	}
	if len(files) < 2 {
		files = nil
	}
	if slices.Equal(files, known) {
		return
	}
	if files == nil {
		delete(c.duplicates, id)
	} else {
		c.duplicates[id] = files
	}
	c.problemGen.Add(1)
}
