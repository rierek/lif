package itemcore

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/rierek/lif/pkg/item"
)

// TrashDir is the folder of the store that holds deleted items. Its dot
// prefix keeps it out of the load, the watch and the search; Delete moves an
// item into <store>/.trash/<id>/ instead of removing it (D87), and only
// EmptyTrash removes files for good.
//
// A trashed item has this layout:
//
//	.trash/.gitignore            "*", so git never sees the trash
//	.trash/<id>/<file>.md        the item file under its old name
//	.trash/<id>/attachments/     its attachment folder, when it had one
//	.trash/<id>/trash.json       a TrashEntry: deletion time, old path, removed links
const TrashDir = ".trash"

const (
	trashMetaFile    = "trash.json"
	trashAttachments = "attachments"
)

// ErrRestoreConflict is wrapped by the error of a Restore that the store
// refuses because the old path or the ID is in use; nothing has changed.
var ErrRestoreConflict = errors.New("cannot restore")

// RemovedLink is a link that a delete removed from a linking item: From is
// the linking item and Kind the field that held the link (parent, blocking or
// blocked_by, as in IncomingLink.LinkType).
type RemovedLink struct {
	From string `json:"from"`
	Kind string `json:"kind"`
}

// TrashEntry describes an item in the trash.
type TrashEntry struct {
	ID        string        `json:"id"`
	Title     string        `json:"title"`
	Type      string        `json:"type"`
	DeletedAt time.Time     `json:"deletedAt"`
	Path      string        `json:"path"` // old path relative to the store
	Links     []RemovedLink `json:"links"`
}

func (c *Core) trashRoot() string { return filepath.Join(c.root, TrashDir) }

// inTrash reports whether the trash holds a folder for id. IDs that Lif
// generates never contain a path separator.
func (c *Core) inTrash(id string) bool {
	_, err := os.Stat(filepath.Join(c.trashRoot(), id))
	return err == nil
}

// pendingTrash is a trash folder that Delete has prepared and not yet filled.
type pendingTrash struct {
	dir string
}

// prepareTrashLocked creates the trash folder of b with its trash.json, which
// names the links that point at b. It runs before any link is removed, so the
// record is complete. The trash gets its .gitignore here, also when the store
// is older than the trash.
func (c *Core) prepareTrashLocked(b *item.Item) (*pendingTrash, error) {
	root := c.trashRoot()
	if err := os.MkdirAll(root, 0755); err != nil {
		return nil, fmt.Errorf("creating trash: %w", err)
	}
	if err := writeTrashGitignore(root); err != nil {
		return nil, fmt.Errorf("writing trash .gitignore: %w", err)
	}

	dir := filepath.Join(root, b.ID)
	if err := os.Mkdir(dir, 0755); err != nil {
		if os.IsExist(err) {
			return nil, fmt.Errorf("the trash already holds %s: restore it or empty the trash first", b.ID)
		}
		return nil, fmt.Errorf("creating trash folder: %w", err)
	}

	c.rebuildIncomingLocked()
	links := []RemovedLink{}
	for _, l := range c.incoming[b.ID] {
		links = append(links, RemovedLink{From: l.FromItem.ID, Kind: l.LinkType})
	}
	meta, err := json.MarshalIndent(TrashEntry{
		ID: b.ID, Title: b.Title, Type: b.Type,
		DeletedAt: time.Now().UTC(), Path: b.Path, Links: links,
	}, "", "  ")
	if err == nil {
		err = os.WriteFile(filepath.Join(dir, trashMetaFile), meta, 0644)
	}
	if err != nil {
		_ = os.RemoveAll(dir)
		return nil, fmt.Errorf("writing %s: %w", trashMetaFile, err)
	}
	return &pendingTrash{dir: dir}, nil
}

// writeTrashGitignore creates .gitignore with "*" in the trash. A file that is
// already there stays as it is.
func writeTrashGitignore(root string) error {
	f, err := os.OpenFile(filepath.Join(root, ".gitignore"), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0644)
	if os.IsExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	_, err = f.WriteString("*\n")
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	return err
}

// moveIn moves the item file, and the attachment folder when there is one,
// into the folder. A failure leaves both where they were.
func (p *pendingTrash) moveIn(itemPath, attachmentsPath string) error {
	if err := os.Rename(itemPath, filepath.Join(p.dir, filepath.Base(itemPath))); err != nil {
		return fmt.Errorf("moving item to the trash: %w", err)
	}
	if _, err := os.Stat(attachmentsPath); err == nil {
		if err := os.Rename(attachmentsPath, filepath.Join(p.dir, trashAttachments)); err != nil {
			_ = os.Rename(filepath.Join(p.dir, filepath.Base(itemPath)), itemPath)
			return fmt.Errorf("moving attachments to the trash: %w", err)
		}
	}
	return nil
}

// discard removes a folder whose delete failed before the move.
func (p *pendingTrash) discard() { _ = os.RemoveAll(p.dir) }

type trashFolder struct {
	TrashEntry
	dir string
}

// trashFoldersLocked reads the trash, newest deletion first. A folder without
// a readable trash.json is not an item of the trash and is left out.
func (c *Core) trashFoldersLocked() []trashFolder {
	dirs, _ := os.ReadDir(c.trashRoot())
	var out []trashFolder
	for _, d := range dirs {
		if !d.IsDir() {
			continue
		}
		dir := filepath.Join(c.trashRoot(), d.Name())
		data, err := os.ReadFile(filepath.Join(dir, trashMetaFile))
		if err != nil {
			continue
		}
		var e TrashEntry
		if json.Unmarshal(data, &e) != nil || e.ID != d.Name() {
			continue
		}
		if e.Links == nil {
			e.Links = []RemovedLink{}
		}
		out = append(out, trashFolder{TrashEntry: e, dir: dir})
	}
	slices.SortFunc(out, func(a, b trashFolder) int {
		if d := b.DeletedAt.Compare(a.DeletedAt); d != 0 {
			return d
		}
		return strings.Compare(a.ID, b.ID)
	})
	return out
}

// TrashList returns the items in the trash, the most recently deleted first.
func (c *Core) TrashList() []TrashEntry {
	c.mu.RLock()
	defer c.mu.RUnlock()
	folders := c.trashFoldersLocked()
	out := make([]TrashEntry, len(folders))
	for i, f := range folders {
		out[i] = f.TrashEntry
	}
	return out
}

// resolveTrashID maps id to a trash folder: an exact match wins, otherwise
// every allowed prefix that id does not already carry is prepended, as in
// resolveIDLocked.
func (c *Core) resolveTrashID(id string, folders []trashFolder) (trashFolder, error) {
	var matches []trashFolder
	for _, f := range folders {
		if f.ID == id {
			return f, nil
		}
	}
	for _, p := range c.config.AllowedPrefixes() {
		if p == "" || strings.HasPrefix(id, p) {
			continue
		}
		for _, f := range folders {
			if f.ID == p+id {
				matches = append(matches, f)
			}
		}
	}
	switch len(matches) {
	case 0:
		return trashFolder{}, ErrNotFound
	case 1:
		return matches[0], nil
	}
	ids := make([]string, len(matches))
	for i, m := range matches {
		ids[i] = m.ID
	}
	slices.Sort(ids)
	return trashFolder{}, &AmbiguousIDError{ID: id, Matches: ids}
}

func exists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}

// Restore brings an item back from the trash: its file under the old path, its
// attachments, and each removed link whose linking item still exists and has
// not taken another value for that link meanwhile. It returns the restored
// item and the links it could not re-add, and publishes a CREATED event.
//
// A restore fails with an error that wraps ErrRestoreConflict, and changes
// nothing, when the old path or the ID is in use.
func (c *Core) Restore(id string) (*item.Item, []RemovedLink, error) {
	c.mu.Lock()
	b, notRestored, err := c.restoreLocked(id)
	if err != nil {
		c.mu.Unlock()
		return nil, nil, err
	}
	// Copy while the write lock is still held: fanOut runs unlocked.
	eventItem := b.Clone()
	c.mu.Unlock()

	c.fanOut([]ItemEvent{{Type: EventCreated, Item: eventItem, ItemID: b.ID}})
	return b.Clone(), notRestored, nil
}

func (c *Core) restoreLocked(id string) (*item.Item, []RemovedLink, error) {
	f, err := c.resolveTrashID(id, c.trashFoldersLocked())
	if err != nil {
		return nil, nil, err
	}

	dest := filepath.Join(c.root, f.Path)
	attDest := filepath.Join(c.root, AttachmentsDir, f.ID)
	attSrc := filepath.Join(f.dir, trashAttachments)
	hasAttachments := exists(attSrc)
	switch {
	case c.idInUseLocked(f.ID):
		return nil, nil, fmt.Errorf("%w %s: another item uses the ID", ErrRestoreConflict, f.ID)
	case exists(dest):
		return nil, nil, fmt.Errorf("%w %s: %s is in use", ErrRestoreConflict, f.ID, f.Path)
	case hasAttachments && exists(attDest):
		return nil, nil, fmt.Errorf("%w %s: %s/%s is in use", ErrRestoreConflict, f.ID, AttachmentsDir, f.ID)
	}

	if err := os.MkdirAll(filepath.Dir(dest), 0755); err != nil {
		return nil, nil, fmt.Errorf("creating directory: %w", err)
	}
	trashedFile := filepath.Join(f.dir, filepath.Base(f.Path))
	if err := os.Rename(trashedFile, dest); err != nil {
		return nil, nil, fmt.Errorf("moving item out of the trash: %w", err)
	}
	if hasAttachments {
		if err := os.Rename(attSrc, attDest); err != nil {
			_ = os.Rename(dest, trashedFile)
			return nil, nil, fmt.Errorf("moving attachments out of the trash: %w", err)
		}
	}
	b, err := c.loadItem(dest)
	if err != nil {
		_ = os.Rename(dest, trashedFile)
		if hasAttachments {
			_ = os.Rename(attDest, attSrc)
		}
		return nil, nil, fmt.Errorf("loading restored item: %w", err)
	}
	c.setItemLocked(b.ID, b)
	c.mainPaths[b.ID] = b.Path
	if c.searchIndex != nil {
		if err := c.searchIndex.IndexItem(b); err != nil {
			c.logWarn("failed to index item %s: %v", b.ID, err)
		}
	}

	notRestored := []RemovedLink{}
	for _, l := range f.Links {
		if !c.readdLinkLocked(b.ID, l) {
			notRestored = append(notRestored, l)
		}
	}
	c.invalidateIncomingLocked()

	if err := os.RemoveAll(f.dir); err != nil {
		c.logWarn("failed to remove trash folder of %s: %v", b.ID, err)
	}
	return b, notRestored, nil
}

// readdLinkLocked puts the link l back on its linking item, which points at
// target, and reports whether it did. A linking item that is gone, that has a
// different parent now, or that cannot be written does not get the link.
func (c *Core) readdLinkLocked(target string, l RemovedLink) bool {
	from, ok := c.items[l.From]
	if !ok {
		return false
	}
	switch l.Kind {
	case "parent":
		if from.Parent != "" && from.Parent != target {
			return false
		}
		from.Parent = target
	case "blocking":
		from.AddBlocking(target)
	case "blocked_by":
		from.AddBlockedBy(target)
	default:
		return false
	}
	if err := c.saveToDisk(from); err != nil {
		c.logWarn("failed to restore link of %s to %s: %v", from.ID, target, err)
		return false
	}
	return true
}

// EmptyTrash removes the items deleted before the given time, or all of them
// when before is nil, for good. It returns the number of items removed.
func (c *Core) EmptyTrash(before *time.Time) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()

	removed := 0
	for _, f := range c.trashFoldersLocked() {
		if before != nil && !f.DeletedAt.Before(*before) {
			continue
		}
		if err := os.RemoveAll(f.dir); err != nil {
			return removed, fmt.Errorf("emptying trash: %w", err)
		}
		removed++
	}
	if before == nil {
		// Folders without a trash.json belong to no item; they go with the rest.
		left, _ := os.ReadDir(c.trashRoot())
		for _, d := range left {
			if d.IsDir() {
				if err := os.RemoveAll(filepath.Join(c.trashRoot(), d.Name())); err != nil {
					return removed, fmt.Errorf("emptying trash: %w", err)
				}
			}
		}
	}
	return removed, nil
}
