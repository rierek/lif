package itemcore

import (
	"fmt"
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
	main := linkKinds(c.mainItemLocked(from), target)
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

// editLinksLocked changes the links of the item id in the files that hold it:
// inMain is applied to the main store's file, inWorktree to that of the
// worktree the item is linked to. A nil func leaves that file alone. A file
// that is gone stays gone. Must be called with c.mu held.
func (c *Core) editLinksLocked(id string, inMain, inWorktree func(*item.Item) bool) error {
	stored, ok := c.items[id]
	if !ok {
		return nil
	}
	wt := c.worktreeLinks[id]
	unsaved := wt == "" && (c.dirty[id] || stored.Path == "") // held in memory only

	var current *item.Item // the file the store shows, as written
	if inMain != nil {
		path := c.findMainItemFile(id)
		if path == "" {
			path = c.idFile(id) // renamed by another process
		}
		if path != "" {
			b, err := c.editFileLocked(path, c.root, inMain, c.saveToDisk)
			if err != nil {
				return err
			}
			current = b
		}
	}
	if wt != "" {
		current = nil
		if inWorktree != nil {
			b, err := c.editFileLocked(c.backingFileLocked(stored), c.worktreeItemsDir(wt), inWorktree,
				func(b *item.Item) error { return c.saveToWorktree(b, wt) })
			if err != nil {
				return err
			}
			current = b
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
	return nil
}

// editFileLocked applies edit to the item file at path, below root, and saves
// it when edit reports a change, under the lock Update takes. It returns the
// item as the file now holds it, nil when there is no file.
func (c *Core) editFileLocked(path, root string, edit func(*item.Item) bool, save func(*item.Item) error) (*item.Item, error) {
	lock, err := filelock.Acquire(path, itemLockTimeout)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("locking %s: %w", path, err)
	}
	defer lock.Release()

	b, err := c.loadItemFrom(path, root)
	if err != nil {
		return nil, fmt.Errorf("loading %s: %w", path, err)
	}
	if edit(b) {
		if err := save(b); err != nil {
			return nil, err
		}
	}
	return b, nil
}
