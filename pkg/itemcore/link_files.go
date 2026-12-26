package itemcore

import (
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"slices"

	"github.com/rierek/lif/internal/filelock"
	"github.com/rierek/lif/pkg/item"
)

// An item linked to a worktree has two files: the worktree's, where its edits
// go, and the main store's. A change of links is applied to each on its own, so
// that each changes only in that link and main never gets worktree text.

// Where the link of a RemovedLink stood when a delete took it from a linking
// item that was linked to a worktree. "" is the main store's file, the only one
// of an item without a worktree.
const (
	linkInMainOfLinked = "main"
	linkInWorktree     = "worktree"
	linkInBoth         = "both"
)

// linkRef is one link an item holds: the field and the ID it names.
type linkRef struct{ kind, target string }

// errUnreadableItem marks a file of an item that is there and cannot be read.
var errUnreadableItem = errors.New("unreadable item file")

// dropLinks takes every link to a target drop accepts from b, records them in
// gone and reports whether there was one.
func dropLinks(b *item.Item, drop func(target string) bool, gone map[linkRef]bool) (changed bool) {
	take := func(kind, target string) bool {
		if !drop(target) {
			return false
		}
		gone[linkRef{kind, target}] = true
		changed = true
		return true
	}
	if b.Parent != "" && take("parent", b.Parent) {
		b.Parent = ""
	}
	b.Blocking = slices.DeleteFunc(b.Blocking, func(id string) bool { return take("blocking", id) })
	b.BlockedBy = slices.DeleteFunc(b.BlockedBy, func(id string) bool { return take("blocked_by", id) })
	return changed
}

// linkKinds is the fields of b that name target; b may be nil.
func linkKinds(b *item.Item, target string) []string {
	var kinds []string
	if b == nil {
		return nil
	}
	if b.Parent == target {
		kinds = append(kinds, "parent")
	}
	if slices.Contains(b.Blocking, target) {
		kinds = append(kinds, "blocking")
	}
	if slices.Contains(b.BlockedBy, target) {
		kinds = append(kinds, "blocked_by")
	}
	return kinds
}

// linkedIncomingLocked lists the links to target that the worktree-linked item
// from holds in its main and its worktree file. Must be called with c.mu held.
func (c *Core) linkedIncomingLocked(from, target string) []RemovedLink {
	stored, ok := c.items[from]
	if !ok {
		return nil
	}
	mainItem, _ := c.mainItemLocked(from) // what cannot be read is not removed either
	main := linkKinds(mainItem, target)
	b, err := c.loadItemFrom(c.backingFileLocked(stored), c.worktreeItemsDir(c.worktreeLinks[from]))
	if err != nil {
		b = nil
	}
	var links []RemovedLink
	for _, kind := range linkKinds(b, target) {
		in := linkInWorktree
		if slices.Contains(main, kind) {
			in = linkInBoth
		}
		links = append(links, RemovedLink{From: from, Kind: kind, In: in})
	}
	for _, kind := range main {
		if !slices.ContainsFunc(links, func(l RemovedLink) bool { return l.Kind == kind }) {
			links = append(links, RemovedLink{From: from, Kind: kind, In: linkInMainOfLinked})
		}
	}
	return links
}

// editLinksOrWarnLocked applies edit to the files of one of the many items a
// change of links goes through, and reports whether it did. An item that cannot
// take it must not stop the others, so it is a warning. Only a file of an item
// without a worktree that cannot be written is an error: the caller says so,
// and Restore repairs it. Must be called with c.mu held.
func (c *Core) editLinksOrWarnLocked(id string, edit func(*item.Item) bool) (bool, error) {
	linked := c.worktreeLinks[id] != ""
	err := c.editLinksLocked(id, edit, edit)
	if err == nil {
		return true, nil
	}
	if linked || errors.Is(err, errUnreadableItem) {
		c.logWarn("links of %s not changed: %v", id, err)
		return false, nil
	}
	return false, err
}

// editLinksLocked changes the links of the item id in the files that hold it:
// inMain is applied to the main store's file, inWorktree to that of the
// worktree the item is linked to. A nil func leaves that file alone. A file
// that is gone stays gone, and a failure on one file does not keep the other
// from being changed. Each func may run twice. Must be called with c.mu held.
func (c *Core) editLinksLocked(id string, inMain, inWorktree func(*item.Item) bool) error {
	stored, ok := c.items[id]
	if !ok {
		return nil
	}
	wt := c.worktreeLinks[id]
	unsaved := wt == "" && (c.dirty[id] || stored.Path == "") // held in memory only

	var current *item.Item // the file the store shows, as written
	var mainErr, worktreeErr error
	if inMain != nil {
		rel, known := c.mainPaths[id]
		if path := c.findMainItemFile(id); path != "" {
			current, mainErr = c.editFileLocked(path, c.root, inMain, c.saveToDisk)
		} else if known {
			c.mainPaths[id] = rel // the watcher needs it to drop the item
		}
	}
	if wt != "" {
		current = nil
		if inWorktree != nil {
			current, worktreeErr = c.editFileLocked(c.backingFileLocked(stored), c.worktreeItemsDir(wt), inWorktree,
				func(b *item.Item) error { return c.saveToWorktree(b, wt) })
		}
	}

	switch {
	case unsaved:
		if inMain != nil && inMain(stored) {
			c.invalidateIncomingLocked()
		}
	case current != nil:
		c.setItemLocked(id, current)
		if wt != "" {
			c.dirty[id] = true
		}
	}
	return errors.Join(mainErr, worktreeErr)
}

// editFileLocked applies edit to the item file at path, below root, and saves
// it when edit reports a change. Only such a file is locked, and then read
// again through the lock, as Update does. It returns the item as the file now
// holds it, nil when there is no file.
func (c *Core) editFileLocked(path, root string, edit func(*item.Item) bool, save func(*item.Item) error) (*item.Item, error) {
	b, err := c.loadItemFrom(path, root)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("%w %s: %w", errUnreadableItem, path, err)
	}
	if !edit(b) {
		return b, nil
	}
	for attempt := 0; ; attempt++ {
		b, err = c.editUnderLock(path, root, edit, save)
		// Another writer replaced the file while this one waited: lock that one.
		if !errors.Is(err, filelock.ErrReplaced) || attempt == staleRetries {
			return b, err
		}
	}
}

// editUnderLock is the locked read and write of editFileLocked.
func (c *Core) editUnderLock(path, root string, edit func(*item.Item) bool, save func(*item.Item) error) (*item.Item, error) {
	lock, err := lockItemFile(path)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("locking %s: %w", path, err)
	}
	defer lock.Release()

	data, err := lock.ReadFile(path)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("reading %s: %w", path, err)
	}
	b, err := c.parseItemFile(bytes.NewReader(data), path, root)
	if err != nil {
		return nil, fmt.Errorf("%w %s: %w", errUnreadableItem, path, err)
	}
	if edit(b) {
		if err := save(b); err != nil {
			return nil, err
		}
	}
	return b, nil
}
