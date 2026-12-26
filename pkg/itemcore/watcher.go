package itemcore

import (
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/rierek/lif/pkg/item"
)

const debounceDelay = 100 * time.Millisecond

// EventType represents the type of change that occurred to an item.
type EventType int

const (
	// EventCreated indicates a new item was created.
	EventCreated EventType = iota
	// EventUpdated indicates an existing item was modified.
	EventUpdated
	// EventDeleted indicates an item was deleted.
	EventDeleted
	// EventResync tells a subscriber that events were dropped because its
	// channel was full, and that it has to reload the full state instead of
	// trusting the increments it has seen so far.
	EventResync
)

// String returns a human-readable representation of the event type.
func (e EventType) String() string {
	switch e {
	case EventCreated:
		return "created"
	case EventUpdated:
		return "updated"
	case EventDeleted:
		return "deleted"
	case EventResync:
		return "resync"
	default:
		return "unknown"
	}
}

// ItemEvent represents a change to an item.
type ItemEvent struct {
	Type   EventType  // The type of change
	Item   *item.Item // The item (nil for Deleted events)
	ItemID string     // Always set, useful for Deleted when Item is nil
}

// subscription represents a subscriber to item events.
type subscription struct {
	ch chan []ItemEvent
	id uint64
	// needsResync is set when a fan-out had to drop this subscriber's events.
	// The next fan-out that finds room leads with an EventResync so the
	// subscriber knows its incremental state is no longer trustworthy.
	needsResync atomic.Bool
}

// Subscribe creates a new subscription to item change events.
// Returns the event channel and an unsubscribe function.
// The channel receives batches of events after debouncing.
// Callers should use defer to call the unsubscribe function.
func (c *Core) Subscribe() (<-chan []ItemEvent, func()) {
	c.subMu.Lock()
	defer c.subMu.Unlock()

	id := atomic.AddUint64(&c.nextSubID, 1)
	ch := make(chan []ItemEvent, 16)

	sub := &subscription{ch: ch, id: id}
	c.subscribers[id] = sub

	unsubscribe := func() {
		c.subMu.Lock()
		defer c.subMu.Unlock()
		if _, ok := c.subscribers[id]; ok {
			close(ch)
			delete(c.subscribers, id)
		}
	}

	return ch, unsubscribe
}

// fanOut sends events to all subscribers (non-blocking).
// A subscriber whose channel is full has its events dropped rather than
// blocking the others, and is marked for resync: the next fan-out that finds
// room leads with an EventResync, so a client that missed events reloads its
// state instead of drifting on top of an incomplete history.
// An empty batch tells subscribers that no item changed but the unreadable
// (UnreadableFiles) or the duplicate (DuplicateIDs) files did.
func (c *Core) fanOut(events []ItemEvent) {
	gen := c.problemGen.Load()
	if c.announcedGen.Swap(gen) == gen && len(events) == 0 {
		return
	}

	c.subMu.RLock()
	defer c.subMu.RUnlock()

	for _, sub := range c.subscribers {
		if sub.needsResync.Load() {
			select {
			case sub.ch <- []ItemEvent{{Type: EventResync}}:
				sub.needsResync.Store(false)
			default:
				// Still full — keep the mark and skip this batch, which the
				// subscriber will recover from the resync snapshot anyway.
				continue
			}
		}

		select {
		case sub.ch <- events:
			// Sent successfully
		default:
			// Subscriber is slow: drop this batch and get a resync marker into
			// its buffer, evicting one queued batch to make room. Waiting for
			// the next fan-out would strand a client that fell behind on the
			// last burst of a busy period, and the evicted batch costs nothing
			// — the client replaces its state from the snapshot anyway.
			sub.needsResync.Store(true)
			select {
			case <-sub.ch:
			default:
			}
			select {
			case sub.ch <- []ItemEvent{{Type: EventResync}}:
				sub.needsResync.Store(false)
			default:
			}
			c.logWarn("subscriber %d: event channel full, dropped %d events, resync sent", sub.id, len(events))
		}
	}
}

// StartWatching begins filesystem monitoring.
// Use Subscribe() to receive item change events via a channel.
// This is the preferred API for new code; Watch() is kept for backward compatibility.
func (c *Core) StartWatching() error {
	return c.Watch(nil)
}

// Watch starts watching the .beans directory for changes.
// The onChange callback is invoked (after debouncing) whenever items are created, modified, or deleted.
// The internal state is automatically reloaded before the callback is invoked.
// Deprecated: Use StartWatching() + Subscribe() for new code.
func (c *Core) Watch(onChange func()) error {
	c.mu.Lock()
	if c.watching {
		c.mu.Unlock()
		return nil // Already watching
	}

	watcher, err := fsnotify.NewWatcher()
	if err != nil {
		c.mu.Unlock()
		return err
	}

	if err := watcher.Add(c.root); err != nil {
		closeWatcher(watcher)
		c.mu.Unlock()
		return err
	}

	// Watch all subdirectories (best effort - don't fail if any can't be watched)
	// Skip dot-prefixed subdirectories (e.g. .worktrees/, .conversations/)
	_ = filepath.WalkDir(c.root, func(path string, d os.DirEntry, err error) error {
		if err != nil || !d.IsDir() || path == c.root {
			return nil
		}
		if strings.HasPrefix(d.Name(), ".") {
			return filepath.SkipDir
		}
		_ = watcher.Add(path)
		return nil
	})

	c.watching = true
	c.done = make(chan struct{})
	c.onChange = onChange
	c.mu.Unlock()

	// Start the watcher goroutine
	go c.watchLoop(watcher)

	return nil
}

// Unwatch stops watching the .beans directory.
func (c *Core) Unwatch() error {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.unwatchLocked()
}

// unwatchLocked stops watching (must be called with lock held).
func (c *Core) unwatchLocked() error {
	if !c.watching {
		return nil
	}

	close(c.done)
	c.watching = false
	c.onChange = nil

	// Close all subscriber channels
	c.subMu.Lock()
	for id, sub := range c.subscribers {
		close(sub.ch)
		delete(c.subscribers, id)
	}
	c.subMu.Unlock()

	return nil
}

// watchLoop processes filesystem events with debouncing.
func (c *Core) watchLoop(watcher *fsnotify.Watcher) {
	defer closeWatcher(watcher)

	var debounceTimer *time.Timer
	var pendingMu sync.Mutex
	pendingChanges := make(map[string]fsnotify.Op)

	// add puts one path into the running debounce batch.
	add := func(name string, op fsnotify.Op) {
		// Accumulate changes during debounce window
		pendingMu.Lock()
		pendingChanges[name] |= op
		pendingMu.Unlock()

		// Start/reset debounce timer
		if debounceTimer != nil {
			debounceTimer.Stop()
		}
		debounceTimer = time.AfterFunc(debounceDelay, func() {
			// Swap out pending changes atomically
			pendingMu.Lock()
			changes := pendingChanges
			pendingChanges = make(map[string]fsnotify.Op)
			pendingMu.Unlock()

			c.handleChanges(changes)
		})
	}

	// queue adds one item file to the batch.
	queue := func(name string, op fsnotify.Op) {
		// Only care about .md files within the .beans directory tree
		if !isItemFile(filepath.Base(name)) {
			return
		}

		// Verify the file is within the .beans directory
		relPath, err := filepath.Rel(c.root, name)
		if err != nil || strings.HasPrefix(relPath, "..") {
			return
		}

		// Skip events from dot-prefixed subdirectories (e.g. .worktrees/, .conversations/)
		if topDir, _, ok := strings.Cut(relPath, string(filepath.Separator)); ok && strings.HasPrefix(topDir, ".") {
			return
		}

		add(name, op)
	}

	for {
		select {
		case <-c.done:
			if debounceTimer != nil {
				debounceTimer.Stop()
			}
			return

		case event, ok := <-watcher.Events:
			if !ok {
				return
			}

			if event.Name == filepath.Join(c.root, ArchiveDir) {
				// The first archive of a store creates archive/: watch it from
				// now on and take the files that got there before the watch.
				if event.Op&fsnotify.Create != 0 {
					_ = watcher.Add(event.Name)
					entries, _ := os.ReadDir(event.Name)
					for _, entry := range entries {
						queue(filepath.Join(event.Name, entry.Name()), fsnotify.Create)
					}
				}
				// archive/ itself moved or removed; fsnotify drops its watch.
				if event.Op&(fsnotify.Remove|fsnotify.Rename) != 0 {
					add(event.Name, event.Op&(fsnotify.Remove|fsnotify.Rename))
				}
				continue
			}

			if event.Op&(fsnotify.Create|fsnotify.Write|fsnotify.Remove|fsnotify.Rename) != 0 {
				queue(event.Name, event.Op)
			}

		case err, ok := <-watcher.Errors:
			if !ok {
				return
			}
			// Log errors but continue watching
			_ = err // In production, you might want to log this
		}
	}
}

// closeWatcher closes a watcher whose events nobody reads any more.
//
// fsnotify 1.10.1 goes on with the events it has read while it closes. For a
// folder that was moved, that has two faults on Linux: it removes the watch by
// descriptor number, which by then can belong to a watcher opened meanwhile, so
// that one misses changes from then on; and it waits, holding its lock, until
// somebody reads the error of a watch that is gone already.
func closeWatcher(w *fsnotify.Watcher) {
	if runtime.GOOS == "linux" {
		go func() {
			for range w.Errors { // ends when w is closed
			}
		}()
		// Without a watch of its own it removes none.
		for _, path := range w.WatchList() {
			_ = w.Remove(path)
		}
	}
	_ = w.Close()
}

// handleChanges processes only the files that changed, updating state incrementally.
func (c *Core) handleChanges(changes map[string]fsnotify.Op) {
	if len(changes) == 0 {
		return
	}

	c.mu.Lock()

	// Check if we're still watching
	if !c.watching {
		c.mu.Unlock()
		return
	}

	var events []ItemEvent

	// Two passes, so the result does not depend on map order. A title edit
	// re-slugs the file: the old path goes and a new one for the same ID
	// appears in one batch. (a) Load every path whose file exists. (b) Drop an
	// item for a gone path only when that path is still the item's main path,
	// so a re-slug, a move or an A->B->A rename publishes no DELETED.
	var gone []string
	for path, op := range changes {
		if path == filepath.Join(c.root, ArchiveDir) {
			// A directory move sends no event per file: every file known
			// below it may be gone.
			gone = append(gone, c.knownArchiveFilesLocked()...)
			continue
		}
		if op&(fsnotify.Create|fsnotify.Write) != 0 && exists(path) {
			if ev, ok := c.loadChangedLocked(path); ok {
				events = append(events, ev)
			}
		} else if op&(fsnotify.Remove|fsnotify.Rename) != 0 {
			gone = append(gone, path)
		}
	}

	var onDisk []string // read once, and only when an item lost its file
	for _, path := range gone {
		id, _ := item.ParseFilename(filepath.Base(path))
		if !exists(path) {
			c.noteReadLocked(path, "", fs.ErrNotExist)
			c.noteDuplicateLocked(id, "")
		}
		if _, known := c.items[id]; !known || exists(path) || filepath.Join(c.root, c.mainPaths[id]) != filepath.Clean(path) {
			continue
		}
		// Another file carries the ID: a second one, or this one moved to a
		// folder that is as new as the move, and so not watched.
		if onDisk == nil {
			onDisk = c.itemFiles()
		}
		if taken, ok := c.takeOverLocked(id, filesOf(onDisk, id)); ok {
			events = append(events, taken...)
			continue
		}
		c.removeItemLocked(id)
		delete(c.mainPaths, id)
		if c.searchIndex != nil {
			if err := c.searchIndex.DeleteItem(id); err != nil {
				c.logWarn("failed to remove item %s from search index: %v", id, err)
			}
		}
		events = append(events, ItemEvent{Type: EventDeleted, ItemID: id})
	}

	callback := c.onChange
	c.mu.Unlock()

	// Fan out to subscribers (outside lock)
	c.fanOut(events)

	// Invoke legacy callback
	if callback != nil {
		callback()
	}
}

// knownArchiveFilesLocked returns the files below archive/ that the store holds
// an item of or has noted as a problem.
func (c *Core) knownArchiveFilesLocked() []string {
	var out []string
	add := func(rel string) {
		if IsArchivedPath(rel) {
			out = append(out, filepath.Join(c.root, rel))
		}
	}
	for _, rel := range c.mainPaths {
		add(rel)
	}
	for _, rels := range c.duplicates {
		for _, rel := range rels {
			add(rel)
		}
	}
	for path, f := range c.unreadableFiles {
		if f.worktreePath == "" && IsArchivedPath(f.File) {
			out = append(out, path)
		}
	}
	return out
}

// takeOverLocked makes one of files the file of the item id, whose own is gone:
// the last one that can be read, as in a load. When none can, the item keeps its
// last known state. It returns the event for subscribers, if any, and false when
// none of the files is there. Must be called with c.mu held.
func (c *Core) takeOverLocked(id string, files []string) ([]ItemEvent, bool) {
	for _, path := range slices.Backward(files) {
		if ev, ok := c.loadChangedLocked(path); ok {
			return []ItemEvent{ev}, true
		}
	}
	for _, path := range slices.Backward(files) {
		if rel, err := itemPath(c.root, path); err == nil && exists(path) {
			c.mainPaths[id] = rel // so that removing that file removes the item
			return nil, true
		}
	}
	return nil, false
}

// loadChangedLocked loads the item file at path into the store and index and
// returns the Created or Updated event. Must be called with c.mu held.
func (c *Core) loadChangedLocked(path string) (ItemEvent, bool) {
	newItem, err := c.loadItem(path)
	c.noteReadLocked(path, "", err)
	if err != nil {
		c.logWarn("failed to load item from %s: %v", path, err)
		return ItemEvent{}, false
	}

	c.noteDuplicateLocked(newItem.ID, newItem.Path)
	stored, existed := c.items[newItem.ID]
	c.mainPaths[newItem.ID] = newItem.Path
	// A linked item goes on showing the worktree's version when main changes.
	if existed && c.worktreeLinks[newItem.ID] != "" && c.dirty[newItem.ID] && stored.ETag() != newItem.ETag() {
		return ItemEvent{}, false
	}
	// Main has caught up with the worktree, by a merge for one: the item is no
	// longer changed there, so its next edit goes to main.
	if c.dirty[newItem.ID] {
		delete(c.worktreeLinks, newItem.ID)
	}
	c.setItemLocked(newItem.ID, newItem)
	delete(c.dirty, newItem.ID) // Disk is now up-to-date

	if c.searchIndex != nil {
		if err := c.searchIndex.IndexItem(newItem); err != nil {
			c.logWarn("failed to index item %s: %v", newItem.ID, err)
		}
	}

	typ := EventCreated
	if existed {
		typ = EventUpdated
	}
	return ItemEvent{Type: typ, Item: newItem.Clone(), ItemID: newItem.ID}, true
}
