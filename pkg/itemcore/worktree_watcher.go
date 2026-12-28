package itemcore

import (
	"errors"
	"io"
	"io/fs"
	"maps"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/rierek/lif/internal/fsretry"
	"github.com/rierek/lif/internal/gitutil"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/safepath"
)

// worktreeWatcher tracks a single worktree's store directory.
type worktreeWatcher struct {
	worktreePath string // root of the worktree (e.g., ~/.lif/worktrees/<project>/<id>)
	itemsDir     string // store dir inside the worktree
	done         chan struct{}

	// changed holds the IDs of the items the worktree changed since its branch
	// left main's; nil when git cannot tell. Guarded by Core.mu.
	changed map[string]bool
}

// WatchWorktreeItems starts watching a worktree's store directory for item changes.
// When items change in the worktree, they are merged into the runtime state as dirty
// (not persisted to the main repo's disk).
// Returns nil if the worktree's store directory doesn't exist.
func (c *Core) WatchWorktreeItems(worktreePath string) error {
	itemsDir := c.worktreeItemsDir(worktreePath)

	// Check if the worktree has a store directory
	if _, err := os.Stat(itemsDir); os.IsNotExist(err) {
		return nil // No store dir in this worktree, nothing to watch
	}

	c.mu.Lock()
	// Check if already watching this worktree
	if c.worktreeWatchers == nil {
		c.worktreeWatchers = make(map[string]*worktreeWatcher)
	}
	if _, exists := c.worktreeWatchers[worktreePath]; exists {
		c.mu.Unlock()
		return nil // Already watching
	}

	wt := &worktreeWatcher{
		worktreePath: worktreePath,
		itemsDir:     itemsDir,
		done:         make(chan struct{}),
		changed:      map[string]bool{}, // nothing to show before the initial scan
	}
	c.worktreeWatchers[worktreePath] = wt
	c.mu.Unlock()

	// Create fsnotify watcher
	watcher, err := fsnotify.NewWatcher()
	if err != nil {
		c.mu.Lock()
		delete(c.worktreeWatchers, worktreePath)
		c.mu.Unlock()
		return err
	}

	if err := watcher.Add(itemsDir); err != nil {
		watcher.Close()
		c.mu.Lock()
		delete(c.worktreeWatchers, worktreePath)
		c.mu.Unlock()
		return err
	}

	// The worktree root too (best effort): moving it moves the store dir with
	// it without any event on the store dir itself.
	_ = watcher.Add(worktreePath)

	// Also watch subdirectories (like archive/)
	_ = filepath.WalkDir(itemsDir, func(path string, d os.DirEntry, err error) error {
		if err != nil || !d.IsDir() || path == itemsDir {
			return nil
		}
		if strings.HasPrefix(d.Name(), ".") {
			return filepath.SkipDir
		}
		_ = watcher.Add(path)
		return nil
	})

	// Initial scan: load existing item files from the worktree into runtime state.
	// Without this, items created in worktrees won't be resolvable via Get()
	// until the watcher picks up a change event.
	var events []ItemEvent
	c.worktreeChangesMu.Lock()
	c.refreshWorktreeChanges(wt)
	c.mu.Lock()
	if !wt.stopped() {
		events = c.overlayWorktreeLocked(wt, nil)
	}
	c.mu.Unlock()
	c.worktreeChangesMu.Unlock()
	c.fanOut(events)

	// Start the watcher goroutine
	go c.worktreeWatchLoop(wt, watcher)

	c.logWarn("watching worktree items: %s", itemsDir)
	return nil
}

// refreshWorktreeChanges asks git which items each of the worktrees changed. It
// must be called with c.worktreeChangesMu held and without c.mu: git takes a
// while, and nothing else should wait for it.
func (c *Core) refreshWorktreeChanges(wts ...*worktreeWatcher) {
	changed := make([]map[string]bool, len(wts))
	var wg sync.WaitGroup
	for i, wt := range wts {
		wg.Go(func() {
			files, ok := gitutil.ChangedSinceFork(c.root, wt.itemsDir)
			if !ok {
				return
			}
			changed[i] = make(map[string]bool)
			for _, file := range files {
				// By ID: a worktree may rename or archive the file.
				id, _ := item.ParseFilename(path.Base(file))
				changed[i][id] = true
			}
		})
	}
	wg.Wait()

	c.mu.Lock()
	defer c.mu.Unlock()
	for i, wt := range wts {
		wt.changed = changed[i]
	}
}

// watchedWorktrees returns the watchers of all worktrees.
func (c *Core) watchedWorktrees() []*worktreeWatcher {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return slices.Collect(maps.Values(c.worktreeWatchers))
}

// unchanged reports that the worktree holds the item id as it was when its
// branch left main's, so a difference from main is main's change. It is false
// when git cannot tell. Must be called with Core.mu held.
func (wt *worktreeWatcher) unchanged(id string) bool {
	return wt.changed != nil && !wt.changed[id]
}

// overlayWorktreeLocked scans a worktree's store directory and loads item files
// that the worktree changed and that differ from the main version into runtime
// state, linked to the worktree.
// only, when not nil, limits the scan to those item IDs. It returns one event
// per item it loaded. Must be called with c.mu held.
func (c *Core) overlayWorktreeLocked(wt *worktreeWatcher, only map[string]bool) []ItemEvent {
	entries, err := os.ReadDir(wt.itemsDir)
	if err != nil {
		return nil
	}

	var events []ItemEvent
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".md") {
			continue
		}

		id, _ := item.ParseFilename(entry.Name())
		if only != nil && !only[id] || wt.unchanged(id) {
			continue
		}

		path := filepath.Join(wt.itemsDir, entry.Name())
		newItem, err := c.loadItemFrom(path, wt.itemsDir)
		if err != nil {
			continue
		}

		// Only load and link if the item differs from the main version.
		// Worktrees branch from main, so most items are identical copies. What
		// memory holds of a linked item is another worktree's version.
		main, existed := c.items[newItem.ID]
		if c.worktreeLinks[newItem.ID] != "" {
			main, _ = c.mainItemLocked(newItem.ID)
		}
		if main != nil && main.ETag() == newItem.ETag() {
			continue // Same content as main — skip
		}

		c.setItemLocked(newItem.ID, newItem)
		c.dirty[newItem.ID] = true
		c.worktreeLinks[newItem.ID] = wt.worktreePath

		if c.searchIndex != nil {
			_ = c.searchIndex.IndexItem(newItem)
		}

		typ := EventCreated
		if existed {
			typ = EventUpdated
		}
		events = append(events, ItemEvent{Type: typ, Item: newItem.Clone(), ItemID: newItem.ID})
	}
	return events
}

// mainItemLocked reads the main store's file of the item id. No item and no
// error means there is none; an error means there is one that cannot be read.
// Must be called with c.mu held.
func (c *Core) mainItemLocked(id string) (*item.Item, error) {
	path := c.findMainItemFile(id)
	if path == "" {
		return nil, nil
	}
	b, err := c.loadItem(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		c.logWarn("failed to load item from %s: %v", path, err)
	}
	return b, err
}

// revertLocked puts the items ids back to what a fresh load would show: the
// main store's version, under that of a watched worktree that differs from it.
// An item that neither holds is dropped; one whose main file cannot be read
// stays as it was, unlinked, and a write is refused until the file is readable.
// Returns the events for subscribers. Must be called with c.mu held.
func (c *Core) revertLocked(ids map[string]bool) []ItemEvent {
	if len(ids) == 0 {
		return nil
	}
	existed := make(map[string]bool, len(ids))
	for id := range ids {
		_, existed[id] = c.items[id]
		delete(c.worktreeLinks, id)
		delete(c.dirty, id)
		b, err := c.mainItemLocked(id)
		switch {
		case b != nil:
			c.setItemLocked(id, b)
			c.mainPaths[id] = b.Path
		case err == nil:
			c.removeItemLocked(id)
		case existed[id]:
			kept := c.items[id].Clone()
			kept.Path = c.mainPaths[id] // what a write is checked against
			_, kept.Slug = item.ParseFilename(filepath.Base(kept.Path))
			c.setItemLocked(id, kept)
		}
	}
	// Sorted by path, the order a restart watches them in (git worktree list).
	for _, path := range slices.Sorted(maps.Keys(c.worktreeWatchers)) {
		c.overlayWorktreeLocked(c.worktreeWatchers[path], ids)
	}

	events := make([]ItemEvent, 0, len(ids))
	for id := range ids {
		b, ok := c.items[id]
		switch {
		case ok:
			if c.searchIndex != nil {
				_ = c.searchIndex.IndexItem(b)
			}
			typ := EventCreated
			if existed[id] {
				typ = EventUpdated
			}
			events = append(events, ItemEvent{Type: typ, Item: b.Clone(), ItemID: id})
		case existed[id]:
			if c.searchIndex != nil {
				_ = c.searchIndex.DeleteItem(id)
			}
			events = append(events, ItemEvent{Type: EventDeleted, ItemID: id})
		}
	}
	return events
}

// detachWorktreeLocked stops watching a worktree and reverts every item linked
// to it. Must be called with c.mu held.
func (c *Core) detachWorktreeLocked(worktreePath string) []ItemEvent {
	wt, exists := c.worktreeWatchers[worktreePath]
	if !exists {
		return nil
	}
	delete(c.worktreeWatchers, worktreePath)
	close(wt.done)
	c.logWarn("stopped watching worktree items: %s", wt.itemsDir)

	ids := make(map[string]bool)
	for id, path := range c.worktreeLinks {
		if path == worktreePath {
			ids[id] = true
		}
	}
	return c.revertLocked(ids)
}

// stopped reports that wt was unwatched. Call it with c.mu held.
func (wt *worktreeWatcher) stopped() bool {
	select {
	case <-wt.done:
		return true
	default:
		return false
	}
}

// storeGone reports that the store directory of a watched worktree is no longer
// there: the worktree was removed or moved without this process.
func (wt *worktreeWatcher) storeGone() bool {
	_, err := os.Stat(wt.itemsDir)
	return errors.Is(err, fs.ErrNotExist)
}

// lockForWrite takes c.mu for a write and first drops every worktree that is
// gone, so that nothing of it can reach the main store even when no file event
// told of its removal. The returned func unlocks and tells the subscribers.
func (c *Core) lockForWrite() (unlock func()) {
	c.mu.Lock()
	events := c.dropGoneWorktreesLocked()
	return func() {
		c.mu.Unlock()
		c.fanOut(events)
	}
}

// dropGoneWorktreesLocked detaches every watched worktree whose store directory
// is gone. It goes by the last answer of git on what the others changed. Must be
// called with c.mu held.
func (c *Core) dropGoneWorktreesLocked() []ItemEvent {
	var events []ItemEvent
	for path, wt := range c.worktreeWatchers {
		if wt.storeGone() {
			events = append(events, c.detachWorktreeLocked(path)...)
		}
	}
	return events
}

// UnwatchWorktreeItems stops watching a worktree's store directory. The items
// linked to it go back to what a fresh load would show.
func (c *Core) UnwatchWorktreeItems(worktreePath string) {
	c.worktreeChangesMu.Lock()
	c.refreshWorktreeChanges(c.watchedWorktrees()...) // another worktree's version may show next
	c.mu.Lock()
	events := c.detachWorktreeLocked(worktreePath)
	c.mu.Unlock()
	c.worktreeChangesMu.Unlock()
	c.fanOut(events)
}

// UnwatchAllWorktrees stops watching all worktree store directories.
func (c *Core) UnwatchAllWorktrees() {
	c.mu.Lock()
	var events []ItemEvent
	for path := range c.worktreeWatchers {
		events = append(events, c.detachWorktreeLocked(path)...)
	}
	c.mu.Unlock()
	c.fanOut(events)
}

// worktreeWatchLoop processes filesystem events from a worktree with debouncing.
func (c *Core) worktreeWatchLoop(wt *worktreeWatcher, watcher *fsnotify.Watcher) {
	defer watcher.Close()

	var debounceTimer *time.Timer
	var pendingMu sync.Mutex
	pendingChanges := make(map[string]fsnotify.Op)

	for {
		select {
		case <-wt.done:
			if debounceTimer != nil {
				debounceTimer.Stop()
			}
			return

		case event, ok := <-watcher.Events:
			if !ok {
				return
			}

			// The store dir or the worktree itself going away concerns every
			// linked item; otherwise only care about .md files.
			dirGone := (event.Name == wt.itemsDir || event.Name == wt.worktreePath) &&
				event.Op&(fsnotify.Remove|fsnotify.Rename) != 0
			if !dirGone {
				if !strings.HasSuffix(event.Name, ".md") {
					continue
				}

				// Verify the file is within the worktree's store directory
				relPath, err := filepath.Rel(wt.itemsDir, event.Name)
				if err != nil || strings.HasPrefix(relPath, "..") {
					continue
				}

				// Skip events from dot-prefixed subdirectories
				if topDir, _, ok := strings.Cut(relPath, string(filepath.Separator)); ok && strings.HasPrefix(topDir, ".") {
					continue
				}
			}

			// Check if this is a relevant event
			relevant := event.Op&fsnotify.Create != 0 ||
				event.Op&fsnotify.Write != 0 ||
				event.Op&fsnotify.Remove != 0 ||
				event.Op&fsnotify.Rename != 0

			if !relevant {
				continue
			}

			pendingMu.Lock()
			pendingChanges[event.Name] |= event.Op
			pendingMu.Unlock()

			if debounceTimer != nil {
				debounceTimer.Stop()
			}
			debounceTimer = time.AfterFunc(debounceDelay, func() {
				pendingMu.Lock()
				changes := pendingChanges
				pendingChanges = make(map[string]fsnotify.Op)
				pendingMu.Unlock()

				c.handleWorktreeChanges(wt, changes)
			})

		case _, ok := <-watcher.Errors:
			if !ok {
				return
			}
		}
	}
}

// handleWorktreeChanges processes item file changes from a worktree.
// Creates/writes are merged into runtime state as dirty.
// Deletes revert to what a fresh load would show (see revertLocked).
func (c *Core) handleWorktreeChanges(wt *worktreeWatcher, changes map[string]fsnotify.Op) {
	if len(changes) == 0 {
		return
	}

	// All worktrees: a revert may show another one's version.
	c.worktreeChangesMu.Lock()
	c.refreshWorktreeChanges(c.watchedWorktrees()...)
	c.mu.Lock()

	// A batch that waited for the lock while the worktree was unwatched must
	// not load it again.
	if wt.stopped() {
		c.mu.Unlock()
		c.worktreeChangesMu.Unlock()
		return
	}

	var events []ItemEvent
	revert := make(map[string]bool)
	if wt.storeGone() {
		events = c.detachWorktreeLocked(wt.worktreePath)
		changes = nil
	}

	// Loads first, deletions after: a re-slug in the worktree delivers the gone
	// old path and the new path of one item in a single batch, and map order
	// must not decide whether the removal wipes the item the new path loaded.
	var gone []string
	loaded := make(map[string]bool)

	for path, op := range changes {
		// The disk decides, not the bits: Write and Remove of one path can
		// share a batch.
		if op&(fsnotify.Create|fsnotify.Write) == 0 || !c.fileExists(path) {
			if op&(fsnotify.Remove|fsnotify.Rename) != 0 {
				gone = append(gone, path)
			}
			continue
		}

		newItem, err := c.loadItemFrom(path, wt.itemsDir)
		if err != nil {
			c.logWarn("failed to load worktree item from %s: %v", path, err)
			continue
		}
		loaded[newItem.ID] = true

		// The worktree took its change back, or git wrote the file as it was at
		// the fork: main's version shows.
		if wt.unchanged(newItem.ID) {
			if c.worktreeLinks[newItem.ID] == wt.worktreePath {
				revert[newItem.ID] = true
			}
			continue
		}

		// Compare against the main repo's version on disk.
		// If they match (e.g. after a rebase), don't link — this item
		// isn't actually modified in the worktree.
		mainPath := c.findMainItemFile(newItem.ID)
		if mainPath != "" {
			mainItem, mainErr := c.loadItemFrom(mainPath, c.root)
			if mainErr == nil && mainItem.ETag() == newItem.ETag() {
				// Worktree version matches main — clear any stale link
				if _, wasLinked := c.worktreeLinks[newItem.ID]; wasLinked {
					revert[newItem.ID] = true
				}
				continue
			}
		}

		_, existed := c.items[newItem.ID]
		c.setItemLocked(newItem.ID, newItem)
		c.dirty[newItem.ID] = true // Mark as dirty — came from worktree, not persisted to main
		c.worktreeLinks[newItem.ID] = wt.worktreePath

		if c.searchIndex != nil {
			if err := c.searchIndex.IndexItem(newItem); err != nil {
				c.logWarn("failed to index worktree item %s: %v", newItem.ID, err)
			}
		}

		if existed {
			events = append(events, ItemEvent{
				Type:   EventUpdated,
				Item:   newItem.Clone(),
				ItemID: newItem.ID,
			})
		} else {
			events = append(events, ItemEvent{
				Type:   EventCreated,
				Item:   newItem.Clone(),
				ItemID: newItem.ID,
			})
		}
	}

	for _, path := range gone {
		// File was deleted in the worktree. Revert the item, unless it lives on
		// in another file of the worktree (a re-slug).
		id, _ := item.ParseFilename(filepath.Base(path))
		if id == "" || loaded[id] || worktreeItemFile(wt.itemsDir, id) != "" {
			continue
		}
		revert[id] = true
	}
	events = append(events, c.revertLocked(revert)...)

	c.mu.Unlock()
	c.worktreeChangesMu.Unlock()

	// Fan out events to subscribers
	c.fanOut(events)

	// Notify worktree manager so the worktree subscription re-emits
	// with updated detected item IDs
	if len(events) > 0 && c.onWorktreeItemsChanged != nil {
		c.onWorktreeItemsChanged()
	}
}

// worktreeItemFile is the live file of the item ID below dir, whatever its slug,
// or "". Dot-directories and archive/ do not count.
func worktreeItemFile(dir, id string) string {
	found := ""
	_ = filepath.WalkDir(dir, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			// archive/ is not a live location: an item moved there is gone.
			if path != dir && (strings.HasPrefix(d.Name(), ".") || path == filepath.Join(dir, ArchiveDir)) {
				return filepath.SkipDir
			}
			return nil
		}
		if fid, _ := item.ParseFilename(d.Name()); fid == id && strings.HasSuffix(d.Name(), ".md") {
			found = path
			return filepath.SkipAll
		}
		return nil
	})
	return found
}

// findMainItemFile returns the full path of the main store's file for the given
// item ID, or an empty string if the main store does not hold it. The answer
// comes from the in-memory mainPaths index — a worktree overlay leaves that
// index alone, so this stays correct while a worktree version is active, and it
// covers items in subdirectories, which a flat directory scan missed.
// Must be called with c.mu held.
func (c *Core) findMainItemFile(id string) string {
	relPath, ok := c.mainPaths[id]
	if !ok {
		return ""
	}
	path := filepath.Join(c.root, relPath)
	if _, err := os.Stat(path); err != nil {
		// The index outlived the file (deleted outside the watcher's view).
		delete(c.mainPaths, id)
		return ""
	}
	return path
}

// loadItemFrom reads and parses an item file, calculating its relative path from the given root.
func (c *Core) loadItemFrom(path string, root string) (*item.Item, error) {
	if err := c.checkFile(root, path); err != nil {
		return nil, err
	}
	var f *os.File
	err := fsretry.Do(func() (err error) {
		f, err = os.Open(path)
		return err
	})
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return c.parseItemFile(safepath.LimitReader(f, c.maxBytes()), path, root)
}

// parseItemFile parses the content of the item file at path, below root.
func (c *Core) parseItemFile(r io.Reader, path, root string) (*item.Item, error) {
	b, err := item.Parse(r)
	if err != nil {
		return nil, err
	}

	// Set metadata from path (relative to the root, not the worktree)
	relPath, err := filepath.Rel(root, path)
	if err != nil {
		return nil, err
	}
	b.Path = filepath.ToSlash(relPath)

	// Extract ID and slug from filename
	filename := filepath.Base(path)
	b.ID, b.Slug = item.ParseFilename(filename)

	// Apply defaults
	if b.Type == "" {
		b.Type = "task"
	}
	if b.Priority == "" {
		b.Priority = "normal"
	}
	if b.Tags == nil {
		b.Tags = []string{}
	}
	if b.Blocking == nil {
		b.Blocking = []string{}
	}
	if b.CreatedAt == nil {
		if b.UpdatedAt != nil {
			b.CreatedAt = b.UpdatedAt
		} else {
			info, statErr := os.Stat(path)
			if statErr == nil {
				modTime := info.ModTime().UTC().Truncate(time.Second)
				b.CreatedAt = &modTime
			}
		}
	}
	if b.UpdatedAt == nil {
		b.UpdatedAt = b.CreatedAt
	}

	return b, nil
}
