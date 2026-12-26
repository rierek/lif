package itemcore

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/rierek/lif/internal/fserr"
	"github.com/rierek/lif/internal/fsretry"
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
// blocked_by, as in IncomingLink.LinkType). To is set only on a link of a
// restored item that Restore dropped because its target is gone: From is then
// the restored item and To the item it pointed at.
type RemovedLink struct {
	From string  `json:"from"`
	Kind string  `json:"kind"`
	To   *string `json:"to,omitempty"`
	// In says which files of a worktree-linked item held the link, so that
	// Restore puts it back there: see linkInBoth.
	In string `json:"in,omitempty"`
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

// checkTrashRoot refuses a .trash that is not a real folder. A clone can carry
// a link or a file of that name, and every trash operation would follow the
// link out of the store. No .trash yet is fine.
func (c *Core) checkTrashRoot() error {
	fi, err := os.Lstat(c.trashRoot())
	switch {
	case os.IsNotExist(err):
		return nil
	case err != nil:
		return fmt.Errorf("reading the trash: %w", fserr.Pathless(err))
	case !fi.IsDir():
		return fmt.Errorf("%s is a link or a file, not a folder: Lif does not use it as the trash", TrashDir)
	}
	return nil
}

// plainTrashName reports whether name is one path element that names a folder
// directly in the trash. A name that ends in a dot or a space is refused, "."
// and ".." among them: Windows drops those and would reach another folder.
func plainTrashName(name string) bool {
	return name != "" && strings.TrimRight(name, ". ") == name && filepath.IsLocal(name) && filepath.Base(name) == name
}

// safeTrashName reports whether a folder without a trash.json may be taken for
// a leftover of the trash, and removed: a plain name that is no dot name.
func safeTrashName(name string) bool {
	return plainTrashName(name) && !strings.HasPrefix(name, ".")
}

// inTrash reports whether the trash holds a folder for id. IDs that Lif
// generates never contain a path separator.
func (c *Core) inTrash(id string) bool {
	_, err := os.Lstat(filepath.Join(c.trashRoot(), id))
	return err == nil
}

// pendingTrash is a trash folder that Delete has prepared and not yet filled.
type pendingTrash struct {
	dir   string
	entry TrashEntry // what trash.json says
}

// prepareTrashLocked creates the trash folder of b with its trash.json, which
// names the links that point at b. It runs before any link is removed, so the
// record is complete. The trash gets its .gitignore here, also when the store
// is older than the trash. Without withLinks the links stay, so the record
// names none.
func (c *Core) prepareTrashLocked(b *item.Item, withLinks bool) (*pendingTrash, error) {
	if err := c.checkTrashRoot(); err != nil {
		return nil, err
	}
	root := c.trashRoot()
	if err := os.MkdirAll(root, 0755); err != nil {
		return nil, fmt.Errorf("creating trash: %w", fserr.Pathless(err))
	}
	if err := writeTrashGitignore(root); err != nil {
		return nil, fmt.Errorf("writing trash .gitignore: %w", fserr.Pathless(err))
	}

	dir := filepath.Join(root, b.ID)
	if err := os.Mkdir(dir, 0755); err != nil {
		if os.IsExist(err) {
			return nil, fmt.Errorf("the trash already holds %s: restore it, or remove it with 'lif trash empty %s', first", b.ID, b.ID)
		}
		return nil, fmt.Errorf("creating trash folder: %w", fserr.Pathless(err))
	}

	links := []RemovedLink{}
	if withLinks {
		c.rebuildIncomingLocked()
		for _, l := range c.incoming[b.ID] {
			if c.worktreeLinks[l.FromItem.ID] == "" {
				links = append(links, RemovedLink{From: l.FromItem.ID, Kind: l.LinkType})
			}
		}
		for _, from := range slices.Sorted(maps.Keys(c.worktreeLinks)) {
			if from != b.ID {
				links = append(links, c.linkedIncomingLocked(from, b.ID)...)
			}
		}
	}
	p := &pendingTrash{dir: dir, entry: TrashEntry{
		ID: b.ID, Title: b.Title, Type: b.Type,
		DeletedAt: time.Now().UTC(), Path: b.Path, Links: links,
	}}
	if err := p.writeMeta(); err != nil {
		_ = os.RemoveAll(dir)
		return nil, err
	}
	return p, nil
}

// writeMeta writes the trash record, through a second file: a crash must not
// leave half a record, which would make the item impossible to restore.
func (p *pendingTrash) writeMeta() error {
	meta, err := json.MarshalIndent(p.entry, "", "  ")
	if err == nil {
		tmp := filepath.Join(p.dir, trashMetaFile+".tmp")
		if err = os.WriteFile(tmp, meta, 0644); err == nil {
			err = renameFile(tmp, filepath.Join(p.dir, trashMetaFile))
		}
	}
	if err != nil {
		return fmt.Errorf("writing %s: %w", trashMetaFile, fserr.Pathless(err))
	}
	return nil
}

// correctLinks brings the links of the record, which was built from memory, in
// line with what removing them found (see removeLinksToLocked): Restore must
// neither lose a link another process added nor bring back one it removed. An
// item that is not in found keeps its entries. The record is written again only
// when it was wrong. found is used up.
func (p *pendingTrash) correctLinks(found map[string]map[linkRef]bool) error {
	links := make([]RemovedLink, 0, len(p.entry.Links))
	for _, l := range p.entry.Links {
		held, read := found[l.From]
		ref := linkRef{l.Kind, p.entry.ID}
		if !read || held[ref] {
			links = append(links, l)
			delete(held, ref)
		}
	}
	for _, from := range slices.Sorted(maps.Keys(found)) {
		for _, kind := range [...]string{"parent", "blocking", "blocked_by"} {
			if found[from][linkRef{kind, p.entry.ID}] {
				links = append(links, RemovedLink{From: from, Kind: kind})
			}
		}
	}
	if slices.Equal(links, p.entry.Links) {
		return nil
	}
	p.entry.Links = links
	return p.writeMeta()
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
// into the folder. attachmentsPath "" leaves the attachments. A failure leaves
// the attachments where they were, and the item file too unless it cannot go
// back: discard tells the two apart.
func (p *pendingTrash) moveIn(itemPath, attachmentsPath string) error {
	if err := moveFile(itemPath, p.itemFile()); err != nil {
		return fmt.Errorf("moving item to the trash: %w", fserr.Pathless(err))
	}
	if _, err := os.Stat(attachmentsPath); err == nil {
		if err := moveFile(attachmentsPath, filepath.Join(p.dir, trashAttachments)); err != nil {
			// Not over a file that another process gave the old name meanwhile.
			_ = moveFile(p.itemFile(), itemPath)
			return fmt.Errorf("moving attachments to the trash: %w", fserr.Pathless(err))
		}
	}
	return nil
}

// itemFile is where the folder holds the item file.
func (p *pendingTrash) itemFile() string {
	return filepath.Join(p.dir, filepath.Base(p.entry.Path))
}

// discard removes the folder of a delete that failed and reports whether it
// did. A folder that holds the item file, maybe the only copy, stays: with its
// trash.json it is an item in the trash like any other.
func (p *pendingTrash) discard() bool {
	if _, err := os.Lstat(p.itemFile()); !os.IsNotExist(err) {
		return false
	}
	_ = os.RemoveAll(p.dir)
	return true
}

type trashFolder struct {
	TrashEntry
	dir string
}

// trashFoldersLocked reads the trash, newest deletion first. A folder without
// a readable trash.json that names its ID is not an item of the trash and is
// left out. A dot name is a valid ID: the prefix of a store may start with one.
// A trash that cannot be read is an error, not an empty trash.
func (c *Core) trashFoldersLocked() ([]trashFolder, error) {
	if err := c.checkTrashRoot(); err != nil {
		return nil, err
	}
	dirs, err := os.ReadDir(c.trashRoot())
	if err != nil && !os.IsNotExist(err) {
		return nil, fmt.Errorf("reading the trash: %w", fserr.Pathless(err))
	}
	var out []trashFolder
	for _, d := range dirs {
		// IsDir is false for a link to a folder: ReadDir does not follow links.
		if !d.IsDir() || !plainTrashName(d.Name()) {
			continue
		}
		dir := filepath.Join(c.trashRoot(), d.Name())
		data, err := readFile(filepath.Join(dir, trashMetaFile))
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
	return out, nil
}

// Trashed returns the items in the trash, the most recently deleted first. A
// trash that cannot be read is an error; a store without a trash lists none.
func (c *Core) Trashed() ([]TrashEntry, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	folders, err := c.trashFoldersLocked()
	if err != nil {
		return nil, err
	}
	out := make([]TrashEntry, len(folders))
	for i, f := range folders {
		out[i] = f.TrashEntry
	}
	return out, nil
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

// checkTrashFolder vets what trash.json says before a restore touches a file.
// The file may come from a clone: the old path must stay inside the store and
// outside the trash, name the item file of that very ID, and the trashed file
// and attachments must be real files and folders, not links. It returns the
// trashed item file and the attachments folder ("" when there is none).
func checkTrashFolder(f trashFolder) (file, attachments string, err error) {
	bad := func(why string) error {
		return fmt.Errorf("the trash entry of %s is not usable: %s", f.ID, why)
	}
	first, _, _ := strings.Cut(filepath.ToSlash(filepath.Clean(f.Path)), "/")
	switch {
	case !filepath.IsLocal(f.Path):
		return "", "", bad("its path leaves the store")
	case strings.EqualFold(first, TrashDir):
		return "", "", bad("its path is inside the trash")
	case !strings.HasSuffix(f.Path, ".md"):
		return "", "", bad("its path is not an item file")
	}
	if id, _ := item.ParseFilename(filepath.Base(f.Path)); id != f.ID {
		return "", "", bad("its path names another ID")
	}
	file = filepath.Join(f.dir, filepath.Base(f.Path))
	if fi, err := os.Lstat(file); err != nil || !fi.Mode().IsRegular() {
		return "", "", bad("the item file is missing or not a plain file")
	}
	att := filepath.Join(f.dir, trashAttachments)
	switch fi, err := os.Lstat(att); {
	case os.IsNotExist(err):
		return file, "", nil
	case err != nil || !fi.IsDir():
		return "", "", bad("the attachments are not a plain folder")
	}
	return file, att, nil
}

// dropVanishedLocked removes the in-memory item id when its file is gone from
// disk. Another process (lif delete, an editor) removed it and the watcher has
// not reported that yet: until it does, the stale entry would make a restore
// of the very item fail with "another item uses the ID". The watcher then
// finds the file back in place and keeps the restored item.
//
// It reports whether it dropped the item. It leaves alone an item that a
// worktree overlays (the main file is not what the core shows then) and one
// whose file only got another name: a rename by another process is no delete.
// The dropped ID is queued for takeVanishedLocked, since the watcher no longer
// finds the item and would never publish DELETED for it.
func (c *Core) dropVanishedLocked(id string) bool {
	if _, ok := c.items[id]; !ok || c.dirty[id] || c.worktreeLinks[id] != "" {
		return false
	}
	rel, ok := c.mainPaths[id]
	if !ok || exists(filepath.Join(c.root, rel)) || c.movedFile(id) != "" {
		return false
	}
	c.vanished = append(c.vanished, id)
	c.forgetItemLocked(id)
	return true
}

// takeVanishedLocked returns DELETED events for the IDs dropVanishedLocked
// dropped since the last call. The caller publishes them after unlocking.
func (c *Core) takeVanishedLocked() []ItemEvent {
	var events []ItemEvent
	for _, id := range c.vanished {
		events = append(events, ItemEvent{Type: EventDeleted, ItemID: id})
	}
	c.vanished = nil
	return events
}

// checkRealParents refuses a rel path inside root whose existing parent
// folders include a link. A parent that does not exist yet is fine: Restore
// creates it as a real folder.
func checkRealParents(root, rel string) error {
	dir := root
	for _, part := range strings.Split(filepath.ToSlash(filepath.Dir(rel)), "/") {
		if part == "." {
			continue
		}
		dir = filepath.Join(dir, part)
		fi, err := os.Lstat(dir)
		if os.IsNotExist(err) {
			return nil
		}
		if err != nil {
			return err
		}
		if fi.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("the folder %s is a link", part)
		}
	}
	return nil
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
// nothing, when the old path or the ID is in use. Any other failure leaves the
// item in the trash too, for another Restore.
func (c *Core) Restore(id string) (*item.Item, []RemovedLink, error) {
	c.mu.Lock()
	events := c.dropGoneWorktreesLocked()
	b, notRestored, err := c.restoreLocked(id)
	events = append(events, c.takeVanishedLocked()...)
	if err != nil {
		c.mu.Unlock()
		c.fanOut(events)
		return nil, nil, err
	}
	// Copy while the write lock is still held: fanOut runs unlocked.
	eventItem := b.Clone()
	c.mu.Unlock()

	c.fanOut(append(events, ItemEvent{Type: EventCreated, Item: eventItem, ItemID: b.ID}))
	return b.Clone(), notRestored, nil
}

func (c *Core) restoreLocked(id string) (*item.Item, []RemovedLink, error) {
	folders, err := c.trashFoldersLocked()
	if err != nil {
		return nil, nil, err
	}
	f, err := c.resolveTrashID(id, folders)
	if err != nil {
		return nil, nil, err
	}
	trashedFile, attSrc, err := checkTrashFolder(f)
	if err != nil {
		return nil, nil, err
	}

	c.dropVanishedLocked(f.ID)
	dest := filepath.Join(c.root, f.Path)
	attDest := filepath.Join(c.root, AttachmentsDir, f.ID)
	hasAttachments := attSrc != ""
	pathInUse := fmt.Errorf("%w %s: %s is in use", ErrRestoreConflict, f.ID, f.Path)
	switch {
	case c.items[f.ID] != nil:
		return nil, nil, fmt.Errorf("%w %s: another item uses the ID, in %s (give it a new ID with lif rename first)", ErrRestoreConflict, f.ID, c.items[f.ID].Path)
	case c.idInUseLocked(f.ID):
		return nil, nil, fmt.Errorf("%w %s: another item uses the ID", ErrRestoreConflict, f.ID)
	case exists(dest):
		return nil, nil, pathInUse
	case hasAttachments && exists(attDest):
		return nil, nil, fmt.Errorf("%w %s: %s/%s is in use", ErrRestoreConflict, f.ID, AttachmentsDir, f.ID)
	}

	// A folder of a cloned store may be a link out of it: MkdirAll and Rename would follow it.
	if err := checkRealParents(c.root, f.Path); err != nil {
		return nil, nil, fmt.Errorf("the trash entry of %s is not usable: %w", f.ID, fserr.Pathless(err))
	}
	if hasAttachments {
		if err := checkRealParents(c.root, filepath.Join(AttachmentsDir, f.ID)); err != nil {
			return nil, nil, fmt.Errorf("the trash entry of %s is not usable: %w", f.ID, fserr.Pathless(err))
		}
	}
	if err := os.MkdirAll(filepath.Dir(dest), 0755); err != nil {
		return nil, nil, fmt.Errorf("creating directory: %w", fserr.Pathless(err))
	}
	// The item file moves last, after all that can fail: as long as it is in the
	// trash the item is, and the next Restore takes attachments that are in the
	// store already as they are.
	b, err := c.loadItemFrom(trashedFile, f.dir)
	if err != nil {
		return nil, nil, fmt.Errorf("loading restored item: %w", fserr.Pathless(err))
	}
	if b.Path, err = itemPath(c.root, dest); err != nil {
		return nil, nil, err
	}
	if hasAttachments {
		if err := os.MkdirAll(filepath.Dir(attDest), 0755); err != nil {
			return nil, nil, fmt.Errorf("creating directory: %w", fserr.Pathless(err))
		}
		if err := moveFile(attSrc, attDest); err != nil {
			return nil, nil, fmt.Errorf("moving attachments out of the trash: %w", fserr.Pathless(err))
		}
	}
	if err := moveFile(trashedFile, dest); err != nil {
		if errors.Is(err, fs.ErrExist) { // another process took the path meanwhile
			err = pathInUse
		} else {
			err = fmt.Errorf("moving item out of the trash: %w", fserr.Pathless(err))
		}
		if hasAttachments && moveFile(attDest, attSrc) != nil {
			err = fmt.Errorf("%s is still in the trash, but its attachments are in the store already (restoring it again repairs this): %w", f.ID, err)
		}
		return nil, nil, err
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
	notRestored = append(notRestored, c.dropStaleLinksLocked(b)...)
	c.invalidateIncomingLocked()

	if err := removeTrashFolder(f.dir); err != nil {
		c.logWarn("failed to remove trash folder of %s: %v", b.ID, err)
	}
	return b, notRestored, nil
}

// readdLinkLocked puts the link l back on its linking item, which points at
// target, in the files that held it, and reports whether it did. A linking item
// that is gone, that has a different parent now, that cannot hold the link any
// more (parent type rule, a cycle through the new link) or that cannot be
// written does not get it.
func (c *Core) readdLinkLocked(target string, l RemovedLink) bool {
	// A linking item that another process deleted and the watcher has not reported yet: writing it
	// back here would undo that delete.
	c.dropVanishedLocked(l.From)
	from, ok := c.items[l.From]
	if !ok {
		return false
	}
	switch l.Kind {
	case "parent":
		to := c.items[target]
		if to == nil || !IsValidParent(c.config, from.Type, to.Type) {
			return false
		}
	case "blocking", "blocked_by":
	default:
		return false
	}
	if c.detectCycleLocked(from, l.Kind, target) != nil {
		return false
	}
	added := false
	add := func(b *item.Item) bool {
		if l.Kind == "parent" && b.Parent != "" && b.Parent != target {
			return false
		}
		added = true
		if slices.Contains(linkKinds(b, target), l.Kind) {
			return false
		}
		switch l.Kind {
		case "parent":
			b.Parent = target
		case "blocking":
			b.AddBlocking(target)
		case "blocked_by":
			b.AddBlockedBy(target)
		}
		return true
	}
	inMain, inWorktree := add, add
	if l.In == linkInWorktree {
		inMain = nil // the main file never had it
	}
	if l.In == linkInMainOfLinked {
		inWorktree = nil // the worktree had taken it away itself
	}
	if err := c.editLinksLocked(from.ID, inMain, inWorktree); err != nil {
		c.logWarn("failed to restore link of %s to %s: %v", from.ID, target, err)
		return false
	}
	return added
}

// dropStaleLinksLocked removes the links of the restored item b that point at
// items that are gone, and returns them as links that did not come back. They
// are reported with From = b and To = the missing item.
func (c *Core) dropStaleLinksLocked(b *item.Item) []RemovedLink {
	var lost []RemovedLink
	// An item in the trash is not gone: restoring it makes the link valid again.
	gone := func(id string) bool { return !c.knownLocked(id) && !c.inTrash(id) }
	if parent := b.Parent; parent != "" && gone(parent) {
		lost = append(lost, RemovedLink{From: b.ID, Kind: "parent", To: &parent})
		b.Parent = ""
	}
	for _, id := range slices.Clone(b.Blocking) {
		if gone(id) {
			lost = append(lost, RemovedLink{From: b.ID, Kind: "blocking", To: &id})
			b.RemoveBlocking(id)
		}
	}
	for _, id := range slices.Clone(b.BlockedBy) {
		if gone(id) {
			lost = append(lost, RemovedLink{From: b.ID, Kind: "blocked_by", To: &id})
			b.RemoveBlockedBy(id)
		}
	}
	if len(lost) > 0 {
		if err := c.saveToDisk(b); err != nil {
			c.logWarn("failed to drop stale links of %s: %v", b.ID, err)
		}
	}
	return lost
}

// EmptyTrash removes the items deleted at or before the given time, or all of
// them when before is nil, for good. It returns the number of items removed.
// A caller that showed a list passes the newest deletion time on it, so an
// item deleted after the list was made stays.
func (c *Core) EmptyTrash(before *time.Time) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()

	folders, err := c.trashFoldersLocked()
	if err != nil {
		return 0, err
	}
	removed := 0
	for _, f := range folders {
		if before != nil && f.DeletedAt.After(*before) {
			continue
		}
		if err := removeTrashFolder(f.dir); err != nil {
			return removed, fmt.Errorf("emptying trash: %w", err)
		}
		removed++
	}
	if before == nil {
		// Folders without a trash.json belong to no item; they go with the rest.
		// Only plain folders under a plain name: never a link, never a dot name.
		left, _ := os.ReadDir(c.trashRoot())
		for _, d := range left {
			if d.IsDir() && safeTrashName(d.Name()) {
				if err := removeTrashFolder(filepath.Join(c.trashRoot(), d.Name())); err != nil {
					return removed, fmt.Errorf("emptying trash: %w", err)
				}
			}
		}
	}
	return removed, nil
}

// PurgeTrashed removes one item from the trash for good. id is the folder name
// or a short ID; a folder without a trash.json is found by its exact name, so a
// leftover that holds an ID back can be cleared. A dot name is taken for a
// leftover only when it carries a prefix of the store.
func (c *Core) PurgeTrashed(id string) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	folders, err := c.trashFoldersLocked()
	if err != nil {
		return err
	}
	dir := ""
	if f, err := c.resolveTrashID(id, folders); err == nil {
		dir = f.dir
	} else if _, own := c.config.PrefixOf(id); safeTrashName(id) || own && plainTrashName(id) {
		if fi, lerr := os.Lstat(filepath.Join(c.trashRoot(), id)); lerr == nil && fi.IsDir() {
			dir = filepath.Join(c.trashRoot(), id)
		}
	}
	if dir == "" {
		return ErrNotFound
	}
	if err := removeTrashFolder(dir); err != nil {
		return fmt.Errorf("removing from the trash: %w", err)
	}
	return nil
}

// removeTrashFolder removes dir for good, tried again like renameFile.
func removeTrashFolder(dir string) error {
	return fserr.Pathless(fsretry.Do(func() error { return os.RemoveAll(dir) }))
}
