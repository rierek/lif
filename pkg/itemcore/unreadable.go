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

// UnreadableFile is an item file that is there and could not be read, or a
// folder of the store that could not be listed. The store goes on showing the
// last known state of its items, if it had one.
type UnreadableFile struct {
	// File is the path relative to its store, with a slash at the end for a
	// folder.
	File string
	// Worktree names the worktree that holds the file, "" for the main store.
	Worktree string
	// ID is the one the file name gives, "" for a folder.
	ID     string
	Reason string
	// ConflictLine is the line of the first Git conflict marker, 0 without one.
	ConflictLine int

	worktreePath string
}

// errDanglingLink is the reason of an item file that is a link to nothing.
var errDanglingLink = errors.New("the file is a link, and the file it leads to does not exist")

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
	if info, statErr := os.Stat(path); statErr == nil && info.IsDir() {
		id, name = "", name+"/"
	}
	f := UnreadableFile{File: name, Worktree: worktree, ID: id, Reason: reason.Error(), ConflictLine: line, worktreePath: worktreePath}
	if had && old == f {
		return
	}
	c.unreadableFiles[path] = f
	c.problemGen.Add(1)
}

// SkipUnreadable makes Load go on past an item file that cannot be read, for a
// server that names the file instead (UnreadableFiles); without it Load fails.
// The store then holds no item of the file, and a write to its ID is refused
// with the reason. Call it before Load.
func (c *Core) SkipUnreadable() { c.skipUnreadable = true }

// knownLocked reports whether id has an item or a file that cannot be read. A
// link to it does not dangle, and no other item may take the ID.
func (c *Core) knownLocked(id string) bool {
	if _, ok := c.items[id]; ok {
		return true
	}
	for _, f := range c.unreadableFiles {
		if f.ID == id {
			return true
		}
	}
	return false
}

// goneLocked reports whether no file of the store can carry id: it is not
// known, and no folder that cannot be listed may hold it. Must be called with
// c.mu held.
func (c *Core) goneLocked(id string) bool {
	for _, f := range c.unreadableFiles {
		if f.Worktree == "" && strings.HasSuffix(f.File, "/") {
			return false
		}
	}
	return !c.knownLocked(id)
}

// unreadableItemError is an ErrNotFound that says why: the item has a file, and
// that cannot be read.
type unreadableItemError struct{ error }

func (unreadableItemError) Is(target error) bool { return target == ErrNotFound }

// notFoundLocked is the error for id, a full or short ID that names no loaded
// item.
func (c *Core) notFoundLocked(id string) error {
	for path, f := range c.unreadableFiles {
		if f.ID != id && !slices.ContainsFunc(c.config.AllowedPrefixes(), func(p string) bool { return p != "" && f.ID == p+id }) {
			continue
		}
		if _, err := c.loadItem(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return unreadableItemError{c.unreadable(path, f.worktreePath, err)}
		}
	}
	return ErrNotFound
}

// forgetUnreadableLocked drops the record of the files of one store, the main
// store for "", else that of a worktree, but for those in except. Must be called
// with c.mu held for writing.
func (c *Core) forgetUnreadableLocked(worktreePath string, except ...string) {
	for path, f := range c.unreadableFiles {
		if f.worktreePath == worktreePath && !slices.Contains(except, path) {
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
		if exists(path) {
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
