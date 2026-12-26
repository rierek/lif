// Package itemcore provides a thread-safe in-memory store for items with filesystem persistence
// and optional file watching for long-running processes.
package itemcore

import (
	"bytes"
	"cmp"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/rierek/lif/internal/filelock"
	"github.com/rierek/lif/internal/fserr"
	"github.com/rierek/lif/internal/fsretry"
	"github.com/rierek/lif/internal/search"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

// worktreeItemsDir returns where this store lives inside the worktree at
// worktreePath: the directory carries the same name as the main store's
// directory, so a project with a legacy store and one with a new store both
// find their items in a worktree checkout.
func (c *Core) worktreeItemsDir(worktreePath string) string {
	return filepath.Join(worktreePath, filepath.Base(c.root))
}

const ArchiveDir = "archive"

// AttachmentsDir holds machine evidence artifacts belonging to an item, one
// subdirectory per item ID (D14/D16: findings documents, diffs, guard
// drafts). It is deliberately NOT dot-prefixed, because item bodies cite
// paths inside it and a hidden path is a poor citation target -- which is
// exactly why the item walk has to skip it by name: the walk loads every
// .md it meets under any visible subdirectory, so a guard draft parked here
// would otherwise be parsed into an item of its own (D24/R-31).
const AttachmentsDir = "attachments"

var ErrNotFound = errors.New("item not found")

// AmbiguousIDError reports a short ID that exists under more than one
// allowed prefix. Matches holds the full IDs, sorted.
type AmbiguousIDError struct {
	ID      string
	Matches []string
}

func (e *AmbiguousIDError) Error() string {
	return fmt.Sprintf("ambiguous ID %q: matches %s (use the full ID)", e.ID, strings.Join(e.Matches, ", "))
}

// resolveIDLocked maps id to the full ID of a loaded item. An exact match
// wins; otherwise every non-empty allowed prefix (lif.prefix or
// lif.extra_prefixes) that id does not already carry is prepended. Must be
// called with the lock held.
func (c *Core) resolveIDLocked(id string) (string, error) {
	if _, ok := c.items[id]; ok {
		return id, nil
	}
	var matches []string
	for _, p := range c.config.AllowedPrefixes() {
		if p == "" || strings.HasPrefix(id, p) {
			continue
		}
		if _, ok := c.items[p+id]; ok {
			matches = append(matches, p+id)
		}
	}
	switch len(matches) {
	case 0:
		return "", c.notFoundLocked(id)
	case 1:
		return matches[0], nil
	}
	slices.Sort(matches)
	return "", &AmbiguousIDError{ID: id, Matches: matches}
}

// PartialWriteError is the failure of a step that follows the write of an
// item: the write is done, so the call must not be repeated as it was made.
// Item is the item as written, nil after a delete.
type PartialWriteError struct {
	Item *item.Item
	Err  error
}

func (e *PartialWriteError) Error() string { return e.Err.Error() }

func (e *PartialWriteError) Unwrap() error { return e.Err }

// ETagMismatchError is returned when an ETag validation fails.
// This allows callers to distinguish concurrency conflicts from other errors.
// Current is empty when there is no file to take an etag from: another process
// renamed, replaced or deleted the item file after the caller read it.
//
// Implicit marks a mismatch of the etag Update took from the item it was given
// because the caller gave none: another write replaced the item after that copy
// was read. Such a caller may read the item and apply its change again.
type ETagMismatchError struct {
	Provided string
	Current  string
	Implicit bool
}

func (e *ETagMismatchError) Error() string {
	if e.Current == "" {
		return fmt.Sprintf("etag mismatch: provided %s, but the item file was renamed, replaced or deleted by another process", e.Provided)
	}
	return fmt.Sprintf("etag mismatch: provided %s, current is %s", e.Provided, e.Current)
}

// ETagRequiredError is returned when require_if_match is enabled and no ETag is provided.
type ETagRequiredError struct{}

func (e *ETagRequiredError) Error() string {
	return "if-match etag is required (set require_if_match: false in config to disable)"
}

// PolicyViolationError is returned when a write would put an item into a status
// whose configured required front matter fields are missing.
type PolicyViolationError struct {
	ItemID  string
	Status  string
	Missing []string
}

func (e *PolicyViolationError) Error() string {
	return fmt.Sprintf("status %q requires front matter field(s) %s: supply them in the same write (e.g. `lif complete %s --commit HEAD`)",
		e.Status, strings.Join(e.Missing, ", "), e.ItemID)
}

// ValidationError is returned when the request itself is refused: an invalid
// field, an unknown link target, a parent the type hierarchy forbids, or a
// link that would close a cycle. It is distinct from a failure of the store
// (file, lock, index), so callers map the two to different error codes
// without matching message text.
type ValidationError struct {
	Err error
}

func (e *ValidationError) Error() string { return e.Err.Error() }

func (e *ValidationError) Unwrap() error { return e.Err }

// NameTakenError refuses a move into or out of the archive: a file stands
// where the item would go.
type NameTakenError struct {
	// Path is that file, relative to the store root, with slashes.
	Path string
}

func (e *NameTakenError) Error() string { return e.Path + " exists already" }

// Invalid returns a ValidationError with the given message. A %w verb in
// format keeps its operand in the error chain.
func Invalid(format string, args ...any) error {
	return &ValidationError{Err: fmt.Errorf(format, args...)}
}

// Core provides thread-safe in-memory storage for items with filesystem persistence.
type Core struct {
	root   string         // absolute path to .beans directory
	config *config.Config // project configuration

	// In-memory state
	mu            sync.RWMutex
	items         map[string]*item.Item // ID -> Item
	dirty         map[string]bool       // IDs of items modified in runtime but not yet persisted to disk
	worktreeLinks map[string]string     // item ID -> worktree path (items linked to a worktree)
	vanished      []string              // IDs dropped by dropVanishedLocked, not yet published as DELETED

	// incoming is the reverse link index: target item ID -> the links pointing
	// at it. Derived state, rebuilt lazily from items — every mutation of items
	// has to clear incomingValid, so go through setItemLocked and
	// removeItemLocked, or call invalidateIncomingLocked for in-place edits.
	incoming      map[string][]IncomingLink
	incomingValid bool

	// mainPaths maps an item ID to its file path relative to root, for items
	// backed by a file in the main store. A worktree overlay replaces the entry
	// in items but never touches this map, so it still answers "which file in
	// the main store holds this item" while a worktree version is active.
	mainPaths map[string]string

	// written maps an item ID to the etag of the bytes this Core last wrote
	// for it. It tells a write of this process from one of another, also after
	// a file watcher has loaded that other write (see WrittenElsewhere).
	written map[string]string

	// duplicates maps an ID that more than one file of the store carries to
	// the paths (relative to root) of all of them. Only one wins in items.
	duplicates map[string][]string

	// unreadableFiles records, by absolute path, the item files the last read
	// of them failed on.
	unreadableFiles map[string]UnreadableFile

	// skipUnreadable: see SkipUnreadable.
	skipUnreadable bool

	// problemGen counts the changes of unreadableFiles and duplicates,
	// announcedGen is the count subscribers were last told of.
	problemGen   atomic.Uint64
	announcedGen atomic.Uint64

	// Search index (optional, see search_build.go)
	searchIndex *search.Index
	indexBuild  *indexBuild // the build under way
	// syncIndex replaces (*search.Index).Sync beside the lock in tests of the build.
	syncIndex func(*search.Index, []*item.Item) error

	// File watching (optional)
	watching               bool
	done                   chan struct{}
	onChange               func()                      // callback when items change (legacy API)
	worktreeWatchers       map[string]*worktreeWatcher // worktree path -> watcher
	onWorktreeItemsChanged func()                      // called when worktree item files change
	goneWorktrees          map[string]bool             // dropped because their store dir was gone

	// Event subscribers (for channel-based API)
	subscribers map[uint64]*subscription
	subMu       sync.RWMutex
	nextSubID   uint64

	// Warning logger for non-fatal errors (defaults to stderr)
	warnWriter io.Writer
}

// New creates a new Core with the given root path and configuration.
func New(root string, cfg *config.Config) *Core {
	return &Core{
		root:            root,
		config:          cfg,
		items:           make(map[string]*item.Item),
		dirty:           make(map[string]bool),
		worktreeLinks:   make(map[string]string),
		mainPaths:       make(map[string]string),
		written:         make(map[string]string),
		duplicates:      make(map[string][]string),
		unreadableFiles: make(map[string]UnreadableFile),
		subscribers:     make(map[uint64]*subscription),
		warnWriter:      os.Stderr,
	}
}

// SetOnWorktreeItemsChanged sets a callback that fires whenever item files
// change in a watched worktree. This is used to trigger worktree subscription
// refreshes so the frontend sees updated item lists.
func (c *Core) SetOnWorktreeItemsChanged(fn func()) {
	c.onWorktreeItemsChanged = fn
}

// SetWarnWriter sets the writer for warning messages.
// Pass nil to disable warnings.
func (c *Core) SetWarnWriter(w io.Writer) {
	c.warnWriter = w
}

// logWarn logs a warning message if a warn writer is configured.
func (c *Core) logWarn(format string, args ...any) {
	if c.warnWriter != nil {
		fmt.Fprintf(c.warnWriter, "warning: "+format+"\n", args...)
	}
}

// setItemLocked stores b under id and invalidates the derived indexes.
// Must be called with c.mu held for writing.
func (c *Core) setItemLocked(id string, b *item.Item) {
	c.items[id] = b
	c.incomingValid = false
}

// removeItemLocked drops the item under id and invalidates the derived indexes.
// Must be called with c.mu held for writing.
func (c *Core) removeItemLocked(id string) {
	delete(c.items, id)
	c.incomingValid = false
}

// invalidateIncomingLocked marks the reverse link index stale. Needed wherever
// item link fields are edited in place, without a store write.
// Must be called with c.mu held for writing.
func (c *Core) invalidateIncomingLocked() {
	c.incomingValid = false
}

// Root returns the absolute path to the .beans directory.
func (c *Core) Root() string {
	return c.root
}

// Config returns the configuration.
func (c *Core) Config() *config.Config {
	return c.config
}

// orphanBackups returns the paths of the non-empty crash-backup directories in
// repo: every directory named .lif.bak-* or .beans.bak-*. The two prefixes are
// treated alike; there is no ambiguity error between them. The error is the
// failure to read repo.
func orphanBackups(repo string) ([]string, error) {
	entries, err := os.ReadDir(repo)
	if err != nil {
		return nil, err
	}
	var backups []string
	for _, entry := range entries {
		name := entry.Name()
		if !entry.IsDir() || !(strings.HasPrefix(name, config.BackupDirPrefix) || strings.HasPrefix(name, config.LegacyBackupDirPrefix)) {
			continue
		}
		backupPath := filepath.Join(repo, name)
		// Check if backup has content
		subentries, err := os.ReadDir(backupPath)
		if err == nil && len(subentries) > 0 {
			backups = append(backups, backupPath)
		}
	}
	return backups, nil
}

// HasOrphanBackup reports whether itemsRoot (a store directory path that may
// not exist) has a sibling .lif.bak-* or .beans.bak-* directory with content --
// the signal that a missing or empty live directory is not "no store here" but
// an interrupted stageAndSwap, and that Core.Load (whose detectOrphanBackup
// below performs the actual repair) should be given the chance to run
// instead of the caller failing outright. Read-only; does not repair.
func HasOrphanBackup(itemsRoot string) bool {
	backups, err := orphanBackups(filepath.Dir(itemsRoot))
	return err == nil && len(backups) > 0
}

// detectOrphanBackup checks for .lif.bak-* and .beans.bak-* orphans left by an
// interrupted stageAndSwap.
// If the live store directory is missing or empty AND exactly one backup exists with content,
// it automatically repairs by renaming the backup back to the store directory.
// If the store directory is missing/empty but multiple or zero backups exist, it logs a warning
// with the exact path and manual recovery command and ensures it exists (empty).
// Backups of both prefixes count together: one of each is two backups.
// Returns true if repair was performed, false otherwise.
func (c *Core) detectOrphanBackup() bool {
	repo := c.repoRoot()

	// Check if the store directory exists and has content
	entries, err := os.ReadDir(c.root)
	if err == nil && len(entries) > 0 {
		// store directory exists and has content; no orphan
		return false
	}

	// The store directory is missing or empty. Look for backups.
	backups, err := orphanBackups(repo)
	if err != nil {
		return false // can't read repo dir, nothing to do
	}

	if len(backups) == 0 {
		// No backups found: ensure the store dir exists (even if empty)
		if err := os.MkdirAll(c.root, 0755); err != nil {
			c.logWarn("failed to create %s directory: %v", filepath.Base(c.root), err)
		}
		return false
	}

	if len(backups) == 1 {
		// Exactly one backup exists: repair by renaming back
		// First remove the empty store dir if it exists
		if err := os.RemoveAll(c.root); err != nil && !os.IsNotExist(err) {
			c.logWarn("failed to clear empty %s directory before repair: %v", filepath.Base(c.root), err)
			// Continue anyway, os.Rename will fail with a clear message
		}
		if err := os.Rename(backups[0], c.root); err != nil {
			c.logWarn("failed to repair %s from backup %s: %v", filepath.Base(c.root), backups[0], err)
			// Ensure the store dir exists even after failed repair
			os.MkdirAll(c.root, 0755)
			return false
		}
		c.logWarn("repaired %s from backup %s (stageAndSwap crash detected and recovered)", filepath.Base(c.root), backups[0])
		return true
	}

	// Multiple backups exist: emit warning with each path and recovery command
	c.logWarn("detected multiple backups of the %s directory (stageAndSwap may have crashed multiple times):", filepath.Base(c.root))
	for _, backup := range backups {
		c.logWarn("  - %s", backup)
		c.logWarn("    To recover: rm -rf %s && mv %s %s", c.root, backup, c.root)
	}
	// Ensure the store dir exists (empty) so Load() can continue
	if err := os.MkdirAll(c.root, 0755); err != nil {
		c.logWarn("failed to create %s directory: %v", filepath.Base(c.root), err)
	}
	return false
}

// Load reads all items from disk into memory.
func (c *Core) Load() error {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.loadFromDisk()
}

// ReloadItem replaces the in-memory copy of id with the file that backs it, for
// a caller whose write failed with an implicit ETagMismatchError. It follows a
// file another process renamed and drops an item whose file is gone. No other
// item is touched. A file that cannot be read leaves memory as it is and is the
// error. Runtime-only items are kept: they exist only in memory.
func (c *Core) ReloadItem(id string) error {
	var events []ItemEvent
	defer func() { c.fanOut(events) }()
	c.mu.Lock()
	defer c.mu.Unlock()

	stored, ok := c.items[id]
	if !ok {
		return nil
	}
	var err error
	events, err = c.refreshLocked(stored)
	if c.items[id] == stored {
		events = nil // nothing changed, so nothing to tell
	}
	return err
}

// DuplicateIDs returns, per ID that more than one file of the store carries,
// the paths of those files: as the last load found them, and as the watcher has
// seen them since. An item answers to one of them only.
func (c *Core) DuplicateIDs() map[string][]string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	out := make(map[string][]string, len(c.duplicates))
	for id, paths := range c.duplicates {
		out[id] = slices.Clone(paths)
	}
	return out
}

// loadFromDisk reads all items from disk (must be called with lock held).
// Loads all .md files from the root directory and any subdirectories. On an
// error the store stays as it was.
func (c *Core) loadFromDisk() error {
	// Migrate legacy directory names (worktrees/ → .worktrees/, conversations/ → .conversations/)
	c.migrateLegacyDirs()

	// Detect and repair .lif.bak-* / .beans.bak-* orphans left by interrupted stageAndSwap
	_ = c.detectOrphanBackup() // best-effort; continue loading even if repair failed

	// A concurrent rename can remove a file between directory read and open.
	// The renamed file may be missed by the walk, so rescan from scratch
	// instead of skipping the vanished one.
	var err error
	for range loadWalkAttempts {
		err = c.walkStoreLocked()
		if !errors.Is(err, fs.ErrNotExist) {
			break
		}
	}
	if err != nil {
		return err
	}

	// Resync the search index if it was active: diff against the freshly
	// reloaded items instead of closing and rebuilding from scratch, so a
	// reload only reindexes what actually changed (AC-02).
	if c.searchIndex != nil {
		if err := c.searchIndex.Sync(c.allItemsLocked()); err != nil {
			c.logWarn("failed to resync search index after reload: %v", err)
		}
	}

	return nil
}

// isItemFile reports whether a file of that name in a folder of the store is an
// item file. .#<name> is the lock that Emacs puts beside a file with unsaved
// changes. Any other leading dot can be that of an ID: lif init takes the name of
// the project folder, such as .dotfiles, as the prefix.
func isItemFile(name string) bool {
	return strings.HasSuffix(name, ".md") && !strings.HasPrefix(name, ".#")
}

// walkItemFiles calls visit for every item file of the store, in the order a
// load reads them, until it returns an error.
//
// A listing may hold neither name of a file that another process renames while
// its folder is read: POSIX leaves that open, and btrfs does so. So when a
// folder has changed by the end of the walk, the store is listed again and the
// files not visited yet are visited: an item never goes missing for being
// renamed.
//
// ponytail: a change shows by the folder's time. A file system that stamps it
// by the clock tick (Linux before 6.13) hides a rename in the same tick as the
// folder's last change, and a network drive that caches folder times may hide
// one too; a lock of the store would be the way past the first.
func (c *Core) walkItemFiles(visit func(path string) error) error {
	visited := make(map[string]bool)
	for attempt := 1; ; attempt++ {
		changedAt := make(map[string]time.Time) // of each folder, before it is read
		err := c.walkOnce(visited, changedAt, visit)
		if err != nil || attempt == loadWalkAttempts || !changed(changedAt) {
			return err
		}
	}
}

// changed reports whether one of the folders is not as it was at its time.
func changed(changedAt map[string]time.Time) bool {
	for dir, at := range changedAt {
		if info, err := os.Lstat(dir); err != nil || !info.ModTime().Equal(at) {
			return true
		}
	}
	return false
}

// walkOnce is one listing of walkItemFiles: it visits the files that are not in
// visited yet and notes in changedAt when each folder last changed.
func (c *Core) walkOnce(visited map[string]bool, changedAt map[string]time.Time, visit func(path string) error) error {
	return filepath.WalkDir(c.root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			// A folder that cannot be listed ends the load: the error names it, so say what to do.
			if d != nil && d.IsDir() && !errors.Is(err, fs.ErrNotExist) {
				return fmt.Errorf("cannot list a folder of the store (make it readable, then start again): %w", err)
			}
			return err
		}

		// Skip dot-prefixed subdirectories (e.g. .worktrees/, .conversations/)
		// — these contain non-item data and should never be walked. The
		// attachments dir is the one visible directory with the same
		// property: it carries an item's evidence artifacts, which include
		// markdown, and only its name keeps it out of the store (D24).
		// archive/ is NOT skipped, deliberately — an archived item stays
		// loaded and addressable.
		if d.IsDir() {
			if path != c.root && (strings.HasPrefix(d.Name(), ".") || path == filepath.Join(c.root, AttachmentsDir)) {
				return filepath.SkipDir
			}
			// Called before the folder is read, so a change during the read shows.
			info, err := d.Info()
			if err != nil {
				return err
			}
			changedAt[path] = info.ModTime()
			return nil
		}

		if !isItemFile(d.Name()) || visited[path] {
			return nil
		}
		visited[path] = true
		if beforeVisitHook != nil {
			beforeVisitHook(path)
		}
		return visit(path)
	})
}

// itemFiles lists the item files of the store in the order a load reads them. It
// reads every folder, so it is for the rare case that the known file of an item
// is gone or is about to go.
func (c *Core) itemFiles() []string {
	var files []string
	_ = c.walkItemFiles(func(path string) error {
		files = append(files, path)
		return nil
	})
	return files
}

// filesOf returns those of files that carry id. The last one holds the item.
func filesOf(files []string, id string) []string {
	var out []string
	for _, path := range files {
		name := filepath.Base(path)
		if !strings.HasPrefix(name, id) {
			continue
		}
		if found, _ := item.ParseFilename(name); found == id {
			out = append(out, path)
		}
	}
	return out
}

// movedFile is where the file of the item id is now that it is no longer where
// the store knows it, "" when it is gone.
func (c *Core) movedFile(id string) string {
	// A file renamed there and back during the walk is listed under both names,
	// so the last one that is still there counts.
	for _, path := range slices.Backward(filesOf(c.itemFiles(), id)) {
		if exists(path) {
			return path
		}
	}
	return ""
}

// loadWalkAttempts bounds how often loadFromDisk rescans after a file vanished
// mid-walk, and how often a walk lists the store again after a folder changed.
const loadWalkAttempts = 5

// beforeVisitHook, when set by a test, runs before each item file of a walk is
// visited.
var beforeVisitHook func(path string)

// walkStoreLocked loads every item file under root and replaces the in-memory
// state with them, only once all of them are read. With skipUnreadable a file
// that cannot be read is recorded and left out; an item the store had of it
// keeps its last known state.
func (c *Core) walkStoreLocked() error {
	items := make(map[string]*item.Item)
	mainPaths := make(map[string]string)
	duplicates := make(map[string][]string)
	var skipped []string
	err := c.walkItemFiles(func(path string) error {
		b, loadErr := c.loadItem(path)
		if loadErr != nil {
			c.noteReadLocked(path, "", loadErr)
			if c.skipUnreadable && !errors.Is(loadErr, fs.ErrNotExist) {
				skipped = append(skipped, path)
				return nil
			}
			return fmt.Errorf("loading %s: %w", path, loadErr)
		}

		// An earlier file that is gone by now was renamed to this one.
		if prev, dup := items[b.ID]; dup && exists(filepath.Join(c.root, prev.Path)) {
			if len(duplicates[b.ID]) == 0 {
				duplicates[b.ID] = []string{prev.Path}
			}
			duplicates[b.ID] = append(duplicates[b.ID], b.Path)
		}
		items[b.ID] = b
		mainPaths[b.ID] = b.Path
		return nil
	})
	if err != nil {
		return err
	}
	for _, path := range skipped {
		c.logWarn("skipped %s: %s", path, c.unreadableFiles[path].Reason)
		id, _ := item.ParseFilename(filepath.Base(path))
		if known := c.items[id]; known != nil && items[id] == nil {
			items[id] = known
			mainPaths[id], _ = itemPath(c.root, path)
		}
	}
	c.forgetUnreadableLocked("", skipped...) // every other main file was read
	if !maps.EqualFunc(c.duplicates, duplicates, slices.Equal) {
		c.problemGen.Add(1)
	}
	c.items, c.mainPaths, c.duplicates = items, mainPaths, duplicates
	c.dirty = make(map[string]bool)
	c.invalidateIncomingLocked()
	return nil
}

// Refresh reads the main-store file of id again and returns a copy of the
// item. It is for a caller that knows another process wrote the file (a hook
// task) and does not want to wait for the file watcher. An item that is
// linked to a worktree, has unsaved state or is gone from the main store is
// returned as held in memory. The search index follows with the file watcher.
func (c *Core) Refresh(id string) (*item.Item, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	stored, ok := c.items[id]
	if !ok {
		return nil, ErrNotFound
	}
	if c.worktreeLinks[id] != "" || c.dirty[id] || stored.Path == "" {
		return stored.Clone(), nil
	}
	b, err := c.loadItem(filepath.Join(c.root, stored.Path))
	if err != nil {
		return nil, err
	}
	c.setItemLocked(b.ID, b)
	c.mainPaths[b.ID] = b.Path
	return b.Clone(), nil
}

// itemPath is path below root in the form of Item.Path: with slashes on every
// OS, like the paths git prints.
func itemPath(root, path string) (string, error) {
	rel, err := filepath.Rel(root, path)
	return filepath.ToSlash(rel), err
}

// loadItem reads and parses a single item file of the main store.
func (c *Core) loadItem(path string) (*item.Item, error) {
	return c.loadItemFrom(path, c.root)
}

// allItemsLocked returns a snapshot slice of every in-memory item. Callers
// must already hold c.mu; the slice aliases the stored *item.Item pointers
// (the same items Sync's callers have always passed) rather than copying
// them.
func (c *Core) allItemsLocked() []*item.Item {
	allItems := make([]*item.Item, 0, len(c.items))
	for _, b := range c.items {
		allItems = append(allItems, b)
	}
	return allItems
}

// Search performs full-text search and returns matching items: the Bleve hits
// (whole words, phrases, fields, fuzzy) followed by items whose title or ID
// contains the query as a substring (see search.LocalMatcher). The item whose ID
// the query is comes first. A text that is no valid query and holds no word
// finds nothing. The search
// index is built on first use unless BuildSearchIndex built it; Create, Update, Delete, the file
// watcher and loadFromDisk keep it current afterwards.
func (c *Core) Search(query string) ([]*item.Item, error) {
	return c.SearchIn(query, 0)
}

// SearchIn is Search limited to the places in; their zero value is what Search
// looks in. A part of the query that names its own field keeps it.
func (c *Core) SearchIn(query string, in SearchFields) ([]*item.Item, error) {
	in = in.Normalize()
	idx, err := c.ensureSearchIndex()
	if err != nil {
		return nil, err
	}
	c.mu.RLock()
	// The index holds one document per item, so the store size is a limit no
	// hit list can exceed: a body-only hit is never cut off.
	limit := max(len(c.items), 1)
	c.mu.RUnlock()

	// Perform search outside the lock (Bleve is thread-safe)
	ids, plain, err := idx.Search(query, limit, in)
	if errors.Is(err, search.ErrNoWords) {
		return []*item.Item{}, nil
	}
	if err != nil {
		return nil, err
	}

	// Read from items map (needs read lock only)
	c.mu.RLock()
	defer c.mu.RUnlock()

	match := search.Matcher(query, in)
	// Half-typed input also finds what its plain words find.
	words := search.Matcher(plain, in)
	seen := make(map[string]bool, len(ids))
	result := make([]*item.Item, 0, len(ids))
	for _, id := range ids {
		if b, ok := c.items[id]; ok {
			seen[id] = true
			result = append(result, b.Clone())
		}
	}
	// Substring/wildcard hits Bleve's whole-word index misses, in ID order.
	var extra []string
	for id, b := range c.items {
		if !seen[id] && (match(b) || words(b)) {
			extra = append(extra, id)
		}
	}
	slices.Sort(extra)
	for _, id := range extra {
		result = append(result, c.items[id].Clone())
	}
	c.HoistID(result, query)
	return result, nil
}

// HoistID moves the item whose full or short ID is query to the front of items.
// Case and surrounding spaces do not count: a phone capitalises the first
// letter. A short ID that fits two items moves neither. A caller that sorts the
// hits of Search uses it to keep that item first.
func (c *Core) HoistID(items []*item.Item, query string) {
	query = strings.TrimSpace(query)
	named := func(id string) int {
		return slices.IndexFunc(items, func(b *item.Item) bool { return strings.EqualFold(b.ID, id) })
	}
	i := named(query)
	if i < 0 {
		matches := 0
		for _, p := range c.config.AllowedPrefixes() {
			if j := named(p + query); p != "" && j >= 0 {
				i, matches = j, matches+1
			}
		}
		if matches != 1 {
			return
		}
	}
	found := items[i]
	copy(items[1:i+1], items[:i])
	items[0] = found
}

// All returns a snapshot of all items, copied under the read lock.
//
// The copies are what makes the result safe to use: callers read the slice
// long after the lock is gone — the GraphQL query resolver and the
// subscription snapshot both serialize it outside the lock — while writers
// mutate the stored structs in place under the write lock (RemoveLinksTo,
// FixBrokenLinks, applyRenameSlug). Handing out the live pointers let a
// reader serialize an item mid-write.
func (c *Core) All() []*item.Item {
	c.mu.RLock()
	defer c.mu.RUnlock()

	result := make([]*item.Item, 0, len(c.items))
	for _, b := range c.items {
		result = append(result, b.Clone())
	}
	return result
}

// Get finds an item by ID and returns a copy, safe to use after the lock is
// gone. A short ID resolves under any allowed prefix (lif.prefix or
// lif.extra_prefixes): with prefix "beans-", Get("abc") matches "beans-abc"
// but Get("ab") does not. A short ID present under two prefixes returns an
// *AmbiguousIDError.
//
// The copy is the contract: writers mutate the stored structs in place
// under the write lock (RemoveLinksTo, FixBrokenLinks, applyRenameSlug), so
// handing out the live pointer would let a caller observe an item mid-write
// or silently write through it into the store.
func (c *Core) Get(id string) (*item.Item, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()

	full, err := c.resolveIDLocked(id)
	if err != nil {
		return nil, err
	}
	return c.items[full].Clone(), nil
}

// NormalizeID resolves a potentially short ID to its full form under any
// allowed prefix (lif.prefix or lif.extra_prefixes). Returns the full ID and
// true if found, or the original ID and false if not found or ambiguous.
func (c *Core) NormalizeID(id string) (string, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()

	full, err := c.resolveIDLocked(id)
	if err != nil {
		return id, false
	}
	return full, true
}

// UpdateOption configures optional behavior for Create/Update operations.
type UpdateOption func(*updateOptions)

type updateOptions struct {
	persist      bool   // whether to write to disk (default: true)
	worktreePath string // if set, write to this worktree's store dir instead of main
	extraSet     map[string]any
	extraUnset   []string
	order        string // if set, Create writes the item with this order value
}

func defaultUpdateOptions() updateOptions {
	return updateOptions{persist: true}
}

// WithPersist controls whether the operation writes to disk.
// When false, the item is only updated in memory and marked as dirty.
func WithPersist(persist bool) UpdateOption {
	return func(o *updateOptions) {
		o.persist = persist
	}
}

// WithWorktreePath writes the item to a worktree's store directory instead of main.
// The item is kept dirty in runtime (not persisted to main).
func WithWorktreePath(path string) UpdateOption {
	return func(o *updateOptions) {
		o.worktreePath = path
	}
}

// WithExtraOps applies extra front matter writes as part of this persist: sets
// first, then unsets, matching the CLI's --set/--unset precedence. Required so
// a status change and the fields its status policy demands land in one file
// write and under one etag.
func WithExtraOps(set map[string]any, unset []string) UpdateOption {
	return func(o *updateOptions) {
		o.extraSet = set
		o.extraUnset = unset
	}
}

// WithOrder makes Create write the item with this order value, in the one write
// that creates the file, so a created hook sees the item in its final state.
func WithOrder(order string) UpdateOption {
	return func(o *updateOptions) { o.order = order }
}

// IsDirty returns true if the item with the given ID has been modified in
// runtime but not yet persisted to disk.
func (c *Core) IsDirty(id string) bool {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.dirty[id]
}

// DirtyIDs returns the IDs of all items that have unsaved changes.
func (c *Core) DirtyIDs() []string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	ids := make([]string, 0, len(c.dirty))
	for id := range c.dirty {
		ids = append(ids, id)
	}
	return ids
}

// HasDirty returns true if there are any unsaved item changes.
func (c *Core) HasDirty() bool {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return len(c.dirty) > 0
}

// WorktreeForItem returns the worktree path linked to the given item ID,
// or empty string if the item is not linked to any worktree.
func (c *Core) WorktreeForItem(id string) string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.worktreeLinks[id]
}

// ItemsForWorktree returns the IDs of all items linked to the given worktree path.
func (c *Core) ItemsForWorktree(worktreePath string) []string {
	c.mu.RLock()
	defer c.mu.RUnlock()
	var ids []string
	for id, wt := range c.worktreeLinks {
		if wt == worktreePath {
			ids = append(ids, id)
		}
	}
	return ids
}

// SaveDirty persists all dirty items to disk and clears their dirty flags.
// Returns the number of items saved.
func (c *Core) SaveDirty() (int, error) {
	defer c.lockForWrite()()

	// All or nothing: no file is saved while one of them cannot be read.
	for id := range c.dirty {
		if b, ok := c.items[id]; ok {
			if err := c.checkSave(b); err != nil {
				return 0, err
			}
		}
	}

	saved := 0
	for id := range c.dirty {
		b, ok := c.items[id]
		if !ok {
			// Item was deleted after being dirtied, just clear flag
			delete(c.dirty, id)
			continue
		}

		if err := c.saveToDisk(b); err != nil {
			return saved, fmt.Errorf("saving item %s: %w", id, err)
		}

		delete(c.dirty, id)
		saved++
	}

	return saved, nil
}

// SaveItem persists a specific dirty item to disk and clears its dirty flag.
func (c *Core) SaveItem(id string) error {
	defer c.lockForWrite()()

	if !c.dirty[id] {
		return nil // Not dirty, nothing to do
	}

	b, ok := c.items[id]
	if !ok {
		delete(c.dirty, id)
		return ErrNotFound
	}

	if err := c.saveToDisk(b); err != nil {
		return fmt.Errorf("saving item %s: %w", id, err)
	}

	delete(c.dirty, id)
	return nil
}

// applyExtraOptions writes o.extraSet then removes o.extraUnset on b.Extra,
// allocating Extra on demand. A key named by both ends up unset.
func applyExtraOptions(b *item.Item, set map[string]any, unset []string) {
	if len(set) == 0 && len(unset) == 0 {
		return
	}
	if b.Extra == nil {
		b.Extra = make(map[string]any)
	}
	for k, v := range set {
		b.Extra[k] = v
	}
	for _, k := range unset {
		delete(b.Extra, k)
	}
}

// PreviewExtras returns a clone of b with the extra ops of opts applied: the
// state Update would write for the same opts. Update applies the ops only
// inside the write, so a caller that must see the extra fields before it
// writes, a gate, previews them here. b itself stays untouched.
func PreviewExtras(b *item.Item, opts ...UpdateOption) *item.Item {
	o := defaultUpdateOptions()
	for _, opt := range opts {
		opt(&o)
	}
	next := b.Clone()
	applyExtraOptions(next, o.extraSet, o.extraUnset)
	return next
}

// MissingRequiredFields returns the subset of fields that b.Extra does not
// carry with a non-blank value. Exported so that read-only callers — the
// check command and the batch preflight of the status verbs — can ask the
// same question the write path asks, instead of each keeping a copy of the
// rule that then drifts.
func MissingRequiredFields(b *item.Item, fields []string) []string {
	var missing []string
	for _, field := range fields {
		v, ok := b.Extra[field]
		if !ok || v == nil || strings.TrimSpace(fmt.Sprint(v)) == "" {
			missing = append(missing, field)
		}
	}
	return missing
}

// statusOnDisk reads the status of the file this item would be written to.
// ok is false when the file is missing, unreadable, or unparseable.
func (c *Core) statusOnDisk(relPath, worktreePath string) (status string, ok bool) {
	if relPath == "" {
		return "", false
	}
	var path string
	if worktreePath != "" {
		path = filepath.Join(c.worktreeItemsDir(worktreePath), relPath)
	} else {
		path = filepath.Join(c.root, relPath)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", false
	}
	return statusOfContent(data)
}

// statusOfContent parses the status out of an item file's bytes.
// ok is false when the content is unparseable.
func statusOfContent(data []byte) (status string, ok bool) {
	b, err := item.Parse(bytes.NewReader(data))
	if err != nil {
		return "", false
	}
	return b.Status, true
}

// requiredFieldsFor is a nil-safe wrapper around c.config's status policy.
func (c *Core) requiredFieldsFor(status string) []string {
	if c.config == nil {
		return nil
	}
	return c.config.RequiredFieldsFor(status)
}

// NewID returns a fresh item ID with the given prefix, one that no loaded item
// and no file in the store uses. See newIDLocked.
func (c *Core) NewID(prefix string) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.newIDLocked(prefix)
}

// maxIDAttempts bounds the search for an unused ID.
const maxIDAttempts = 1000

// newIDLocked generates IDs until one is unused. Besides the loaded items it
// looks at the files on disk, because another lif process may have created an
// item since this one loaded the store. Two processes that pick the same free
// ID in the same instant can still collide: that window is the time between
// this check and the write of the new file.
func (c *Core) newIDLocked(prefix string) (string, error) {
	length := 4
	if c.config != nil && c.config.Items.IDLength > 0 {
		length = c.config.Items.IDLength
	}
	for range maxIDAttempts {
		suffix, err := item.NewID("", length)
		if err != nil {
			return "", fmt.Errorf("generating item ID: %w", err)
		}
		if !c.suffixTakenLocked(prefix, suffix) {
			return prefix + suffix, nil
		}
	}
	return "", fmt.Errorf("no unused item ID found in %d tries: raise items.id_length", maxIDAttempts)
}

// suffixTakenLocked reports whether prefix+suffix, or suffix under any other
// allowed prefix, is already used by an item, a file of the store or an item
// in the trash, so a short ID stays unambiguous and a trashed item can be
// restored under its own ID.
func (c *Core) suffixTakenLocked(prefix, suffix string) bool {
	if c.idInUseLocked(prefix+suffix) || c.inTrash(prefix+suffix) {
		return true
	}
	for _, p := range c.config.AllowedPrefixes() {
		if p != prefix && (c.idInUseLocked(p+suffix) || c.inTrash(p+suffix)) {
			return true
		}
	}
	return false
}

// idInUseLocked reports whether an item or a file of the store (top level or
// one directory down, e.g. archive/) already carries id. It does not search
// deeper: every create asks it.
func (c *Core) idInUseLocked(id string) bool {
	if c.knownLocked(id) {
		return true
	}
	prefix := id + "--"
	var subdirs []string
	entries, _ := os.ReadDir(c.root)
	for _, e := range entries {
		switch {
		case e.IsDir() && !strings.HasPrefix(e.Name(), "."):
			subdirs = append(subdirs, filepath.Join(c.root, e.Name()))
		case strings.HasPrefix(e.Name(), prefix) && strings.HasSuffix(e.Name(), ".md"):
			return true
		}
	}
	for _, dir := range subdirs {
		sub, _ := os.ReadDir(dir)
		for _, e := range sub {
			if strings.HasPrefix(e.Name(), prefix) && strings.HasSuffix(e.Name(), ".md") {
				return true
			}
		}
	}
	return false
}

// Create adds a new item, generating an ID if needed.
// By default, persists to disk. Use WithPersist(false) to only update runtime state.
func (c *Core) Create(b *item.Item, opts ...UpdateOption) error {
	o := defaultUpdateOptions()
	for _, opt := range opts {
		opt(&o)
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	// Generate ID if not provided
	if b.ID == "" {
		prefix := ""
		if c.config != nil {
			prefix = c.config.Items.Prefix
		}
		id, err := c.newIDLocked(prefix)
		if err != nil {
			return err
		}
		b.ID = id
	}

	// Set timestamps
	now := time.Now().UTC().Truncate(time.Second)
	b.CreatedAt = &now
	b.UpdatedAt = &now

	if o.order != "" {
		b.Order = o.order
	}
	applyExtraOptions(b, o.extraSet, o.extraUnset)

	if fields := c.requiredFieldsFor(b.Status); len(fields) > 0 {
		if missing := MissingRequiredFields(b, fields); len(missing) > 0 {
			return &PolicyViolationError{ItemID: b.ID, Status: b.Status, Missing: missing}
		}
	}

	if o.persist {
		// Write to disk
		if err := c.saveToDisk(b); err != nil {
			return err
		}
	} else {
		// Runtime-only: the etag tells two copies of it apart, as in Update.
		content, err := b.Render()
		if err != nil {
			return err
		}
		b.SetContentETag(content)
		c.dirty[b.ID] = true
	}

	// Add to in-memory map
	c.setItemLocked(b.ID, b.Clone())

	// Update search index if active (best-effort, don't fail create).
	if c.searchIndex != nil {
		if err := c.searchIndex.IndexItem(b); err != nil {
			c.logWarn("failed to index item %s: %v", b.ID, err)
		}
	}

	return nil
}

// itemLockTimeout bounds the wait of an --if-match update for another process
// that holds the item's file lock. A holder keeps it for one read and one
// write of a small file, so the bound only matters for a stuck process. It is
// a variable so that a test can shorten it.
var itemLockTimeout = 10 * time.Second

// Update modifies an existing item.
// If ifMatch is provided, validates the current version's etag matches before updating.
// The check and the write run under a lock on the item's file that every lif
// process respects, so of two simultaneous updates with the same etag only
// one succeeds. An update without ifMatch checks and locks against the etag b
// was read with, so a copy that another write has since replaced fails with an
// ETagMismatchError with Implicit set instead of undoing that write. With an
// ifMatch the copy must be of that state too. For an item linked to a worktree
// all of this is measured against the file in the worktree. A refused write
// reads the backing file again, so that the next Get gives its state, and sends
// subscribers an UPDATED event with it. If that file cannot be read, the error
// names it instead and memory keeps the last known state.
// By default, persists to disk. Use WithPersist(false) to only update runtime state.
func (c *Core) Update(b *item.Item, ifMatch *string, opts ...UpdateOption) error {
	o := defaultUpdateOptions()
	for _, opt := range opts {
		opt(&o)
	}

	// Deferred first, so it runs after the unlock: what a refusal tells the
	// subscribers.
	var events []ItemEvent
	defer func() { c.fanOut(events) }()
	defer c.lockForWrite()()

	// Verify item exists in memory
	storedItem, ok := c.items[b.ID]
	if !ok {
		return c.notFoundLocked(b.ID)
	}
	refuse := func(mismatch *ETagMismatchError) error {
		var err error
		if events, err = c.refreshLocked(storedItem); err != nil {
			return err
		}
		return mismatch
	}

	// Validate etag if provided or required
	requireIfMatch := c.config != nil && c.config.Items.RequireIfMatch

	if requireIfMatch && (ifMatch == nil || *ifMatch == "") {
		return &ETagRequiredError{}
	}

	// Auto-route to linked worktree if no explicit path given
	wtPath := o.worktreePath
	if wtPath == "" {
		wtPath = c.worktreeLinks[b.ID]
	}

	// A linked item lives in its worktree: that file is what an etag is compared
	// with and what the lock guards, not the main store's and not what memory
	// holds, which can be behind it.
	linked := o.worktreePath == "" && wtPath != ""

	// ifMatch names the state the caller means, read the state b was built on.
	// Both must be what backs the item, so that neither a write of another
	// process nor a change built on an outdated copy is lost without an error.
	// An item that was never read from the store has no etag of its own: without
	// an If-Match it takes the stored one. Under a worktree path given by the
	// caller b is no copy of the file it goes to.
	expected := ""
	if ifMatch != nil {
		expected = *ifMatch
	}
	implicit := expected == ""
	read := b.ReadETag()
	switch {
	case implicit && read == "":
		read = storedItem.ETag()
	case !implicit && o.worktreePath != "":
		read = ""
	}

	// The file that backs the item, "" for a runtime-only one.
	file := ""
	switch {
	case linked:
		file = c.backingFileLocked(storedItem)
	case storedItem.Path != "" && !c.dirty[b.ID]:
		file = filepath.Join(c.root, storedItem.Path)
	}

	// The in-process lock does not stop another lif process from writing
	// between the etag check and the write below, so a write to the main store
	// or a linked worktree also holds an exclusive lock on the item file from
	// before the etag is read until Update returns.
	var lock *filelock.Lock
	if linked || o.persist && wtPath == "" && storedItem.Path != "" && (!implicit || !c.dirty[b.ID]) {
		path := file
		if path == "" {
			path = filepath.Join(c.root, storedItem.Path)
		}
		var err error
		lock, err = lockItemFile(path)
		switch {
		case err == nil:
			defer lock.Release()
		case os.IsNotExist(err):
			// The file the etag names is gone: another process renamed it (a
			// title change does, once the file is written), moved or deleted it
			// since this one read the store. The etag cannot match, and a write
			// would put the old file name back next to the new one. A linked
			// item without any file left has nothing to retry on.
			if linked {
				_, statErr := os.Stat(c.backingFileLocked(storedItem))
				implicit = implicit && statErr == nil
			}
			return refuse(&ETagMismatchError{Provided: cmp.Or(expected, read), Implicit: implicit})
		case errors.Is(err, filelock.ErrTimeout):
			return fmt.Errorf("item %s is locked by another process (waited %s): %w", b.ID, itemLockTimeout, err)
		default:
			return fmt.Errorf("locking item %s: %w", b.ID, err)
		}
	}

	// The backing file serves both checks below: the etag, and the previous
	// status the field policy is measured from. Both want the same bytes, so
	// read them once. Read them here rather than before taking the lock: a read
	// outside the lock leaves a window in which another writer replaces the
	// file, which would turn a stale If-Match into a silent accept — the exact
	// lost update the etag exists to prevent.
	//
	// Under a worktree path given by the caller, the etag comes from the main
	// store and the status policy measures against the worktree copy below.
	var content []byte
	var haveContent bool
	if file != "" {
		if lock != nil {
			// Read through the lock: it also says whether the name still
			// leads to the file it guards. A writer that waited may find that
			// the one that went first renamed or replaced the file.
			data, err := lock.ReadFile(file)
			if os.IsNotExist(err) || errors.Is(err, filelock.ErrReplaced) {
				return refuse(&ETagMismatchError{Provided: cmp.Or(expected, read), Implicit: implicit})
			}
			if err != nil {
				return fmt.Errorf("reading item %s: %w", b.ID, err)
			}
			content, haveContent = data, true
		} else if data, err := os.ReadFile(file); err == nil {
			content, haveContent = data, true
		}
	}

	// Without the file, the stored copy describes the state being replaced:
	// Get, Create and Update clone on both ingress and egress, so the caller's
	// changes to b never reach it before setItemLocked below.
	current := storedItem.ETag()
	if haveContent {
		current = item.ETagOf(content) // the same definition item.ETag uses
	}
	if err := conflict(expected, read, current); err != nil {
		return refuse(err)
	}

	applyExtraOptions(b, o.extraSet, o.extraUnset)

	if fields := c.requiredFieldsFor(b.Status); len(fields) > 0 {
		var prev string
		var ok bool
		if haveContent && (linked || wtPath == "") {
			prev, ok = statusOfContent(content)
		} else {
			prev, ok = c.statusOnDisk(storedItem.Path, wtPath)
		}
		if !ok || prev != b.Status {
			if missing := MissingRequiredFields(b, fields); len(missing) > 0 {
				return &PolicyViolationError{ItemID: b.ID, Status: b.Status, Missing: missing}
			}
		}
	}

	// After the etag, lock and policy checks, so a failed update leaves b alone: a new parent ends the order among the old siblings (D96): the item lands
	// in its natural place among the new ones. An order set in the same update
	// stays.
	if b.Parent != storedItem.Parent && b.Order == storedItem.Order {
		b.Order = ""
	}

	// Where the item lives is the store's to say: a rename or an archive since b
	// was read moved the file and kept its bytes, so the etag still matches.
	b.Path, b.Slug = storedItem.Path, storedItem.Slug
	if linked {
		// The worktree may have renamed its file or moved it into a folder.
		b.Path, _ = itemPath(c.worktreeItemsDir(wtPath), file)
		_, b.Slug = item.ParseFilename(filepath.Base(file))
	}

	// Update timestamp
	now := time.Now().UTC().Truncate(time.Second)
	b.UpdatedAt = &now

	if wtPath != "" {
		// Write to the worktree's store dir; keep dirty in main
		if err := c.saveToWorktree(b, wtPath); err != nil {
			return err
		}
		c.dirty[b.ID] = true
	} else if o.persist {
		// Write to disk
		if err := c.saveToDisk(b); err != nil {
			return err
		}
		// Clear dirty flag since we just persisted
		delete(c.dirty, b.ID)
	} else {
		// Runtime-only: the etag moves with the content all the same, so that a
		// copy read before this write fails like one read before a write to disk.
		content, err := b.Render()
		if err != nil {
			return err
		}
		b.SetContentETag(content)
		c.dirty[b.ID] = true
	}

	// Update in-memory map
	c.setItemLocked(b.ID, b.Clone())

	// Update search index if active (best-effort, don't fail update).
	if c.searchIndex != nil {
		if err := c.searchIndex.IndexItem(b); err != nil {
			c.logWarn("failed to update item %s in search index: %v", b.ID, err)
		}
	}

	return nil
}

// refreshLocked brings memory up to the file that backs stored, which a refused
// write found it to differ from, and returns the event that tells subscribers
// what is there now, for the caller to publish once unlocked. The event is sent
// also when memory was current: a subscriber can be behind through a lost event
// or a reload that sent none, and would else be refused forever. Without a
// readable file memory stays, and the error says why unless the file is gone; a
// main-store item whose file is gone is dropped.
func (c *Core) refreshLocked(stored *item.Item) ([]ItemEvent, error) {
	b, err := c.readBackingLocked(stored)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		err = nil
		if c.worktreeLinks[stored.ID] == "" && c.dropVanishedLocked(stored.ID) {
			return c.takeVanishedLocked(), nil
		}
	case err == nil && b != nil && b.ID == stored.ID && (b.ETag() != stored.ETag() || b.Path != stored.Path):
		c.setItemLocked(b.ID, b)
		if c.worktreeLinks[b.ID] != "" {
			c.dirty[b.ID] = true
		} else {
			c.mainPaths[b.ID] = b.Path
		}
		if c.searchIndex != nil {
			if err := c.searchIndex.IndexItem(b); err != nil {
				c.logWarn("failed to update item %s in search index: %v", b.ID, err)
			}
		}
	}
	current, ok := c.items[stored.ID]
	if !ok {
		return nil, err
	}
	return []ItemEvent{{Type: EventUpdated, Item: current.Clone(), ItemID: current.ID}}, err
}

// readBackingLocked reads the file that backs stored, following a main-store
// file another process renamed or archived. It returns nil, nil for a
// runtime-only item.
func (c *Core) readBackingLocked(stored *item.Item) (*item.Item, error) {
	path := c.backingFileLocked(stored)
	if path == "" {
		return nil, nil
	}
	var b *item.Item
	var err error
	wt := c.worktreeLinks[stored.ID]
	if wt != "" {
		b, err = c.loadItemFrom(path, c.worktreeItemsDir(wt))
	} else if b, err = c.loadItem(path); errors.Is(err, fs.ErrNotExist) {
		if moved := c.movedFile(stored.ID); moved != "" {
			path = moved
			b, err = c.loadItem(path)
		}
	}
	if err != nil {
		return nil, c.unreadable(path, wt, err)
	}
	return b, nil
}

// unreadable is the refusal of a write that needs the file at path, in the main
// store or in that of worktree. It names the file relative to its store: the
// message reaches the clients of the server.
func (c *Core) unreadable(path, worktree string, err error) error {
	root := c.root
	if worktree != "" {
		root = c.worktreeItemsDir(worktree)
	}
	name, relErr := itemPath(root, path)
	if relErr != nil {
		name = filepath.Base(path)
	}
	if worktree != "" {
		name += " in worktree " + filepath.Base(worktree)
	}
	reason, line := readFailure(path, err)
	if line > 0 {
		return fmt.Errorf("cannot read %s, nothing was written: %w. Resolve them in the file, then try again.", name, reason)
	}
	return fmt.Errorf("cannot read %s, nothing was written: %w", name, reason)
}

// readFailure is why the file at path, whose read ended in err, cannot be read,
// and the line of its first Git conflict marker, 0 without one.
func readFailure(path string, err error) (reason error, conflictLine int) {
	// A person can act on a conflict, not on the parser error it causes.
	if line := conflictMarkerLine(path); line > 0 {
		return fmt.Errorf("the file holds unresolved Git conflict markers (line %d)", line), line
	}
	var pathErr *fs.PathError
	if errors.As(err, &pathErr) {
		err = pathErr.Err // it repeats the full path
	}
	return err, 0
}

// conflictMarkerLine is the line of the first Git conflict marker in the file
// at path, 0 without one.
func conflictMarkerLine(path string) int {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0
	}
	if bytes.HasPrefix(data, []byte("<<<<<<< ")) {
		return 1
	}
	before, _, found := bytes.Cut(data, []byte("\n<<<<<<< "))
	if !found {
		return 0
	}
	return bytes.Count(before, []byte("\n")) + 2
}

// readableLocked refuses a write that needs stored while its file is there and
// cannot be read.
func (c *Core) readableLocked(stored *item.Item) error {
	if _, err := c.readBackingLocked(stored); !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

// movableLocked refuses to move or trash stored while one of its files, the
// backing one or the main store's, cannot be read.
func (c *Core) movableLocked(stored *item.Item) error {
	if err := c.readableLocked(stored); err != nil {
		return err
	}
	if rel := c.mainPaths[stored.ID]; rel != "" {
		return c.checkOverwrite(filepath.Join(c.root, rel), "")
	}
	return nil
}

// CheckReadable is readableLocked for a caller that asks before it starts a
// write of several steps, so that a refusal leaves everything as it was. An
// unknown id passes, unless a file of that ID cannot be read.
func (c *Core) CheckReadable(id string) error {
	c.mu.RLock()
	defer c.mu.RUnlock()
	stored, ok := c.items[id]
	if !ok {
		if err := c.notFoundLocked(id); err != ErrNotFound {
			return err
		}
		return nil
	}
	return c.readableLocked(stored)
}

// checkOverwrite refuses to replace a file at path that cannot be read: what
// memory holds is older than what is in it. worktree is that of the file, "" for
// one of the main store.
func (c *Core) checkOverwrite(path, worktree string) error {
	if _, err := c.loadItem(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return c.unreadable(path, worktree, err)
	}
	return nil
}

// backingFileLocked is the file that holds the state of stored: the copy in its
// worktree for a linked item, the main-store file otherwise, "" for a
// runtime-only item.
func (c *Core) backingFileLocked(stored *item.Item) string {
	if wt := c.worktreeLinks[stored.ID]; wt != "" {
		return worktreeFile(c.worktreeItemsDir(wt), stored.ID, stored.Slug)
	}
	if c.dirty[stored.ID] || stored.Path == "" {
		return ""
	}
	return filepath.Join(c.root, stored.Path)
}

// worktreeFile is the file of an item in the worktree store dir: the one of its
// name, else the one the worktree renamed or moved into a folder, found by ID,
// else the name a new file gets.
func worktreeFile(dir, id, slug string) string {
	path := filepath.Join(dir, item.BuildFilename(id, slug))
	if _, err := os.Stat(path); err != nil {
		if other := worktreeItemFile(dir, id); other != "" {
			return other
		}
	}
	return path
}

// osRename moves a file or a folder of the store. Tests replace it to refuse a
// move: no file mode does that on every system and for every user.
var osRename = os.Rename

// renameFile moves a file or a folder of the store, and tries again while
// Windows refuses because another process has the file open for a moment.
func renameFile(from, to string) error {
	return fsretry.Do(func() error { return osRename(from, to) })
}

// moveFile is renameFile that never replaces a file: when to is taken, also by a
// file that appeared since the caller looked, the error is fs.ErrExist.
func moveFile(from, to string) error {
	return fsretry.Do(func() error {
		if exists(to) {
			return fs.ErrExist
		}
		return osRename(from, to)
	})
}

// lockItemFile locks the item file at path against other writers, for up to
// itemLockTimeout.
func lockItemFile(path string) (lock *filelock.Lock, err error) {
	err = fsretry.Do(func() error {
		lock, err = filelock.Acquire(path, itemLockTimeout)
		return err
	})
	return lock, err
}

// readFile is os.ReadFile, tried again like renameFile.
func readFile(path string) (content []byte, err error) {
	err = fsretry.Do(func() error {
		content, err = os.ReadFile(path)
		return err
	})
	return content, err
}

func etagOfFile(path string) (string, error) {
	content, err := readFile(path)
	if err != nil {
		return "", err
	}
	return item.ETagOf(content), nil
}

// WrittenElsewhere reports that the file of b holds neither what b was read
// from nor what this Core last wrote: another process wrote it, whether or not
// a file watcher has loaded that write since. A file that is gone counts too.
// It is false for a runtime-only item, which has no file.
func (c *Core) WrittenElsewhere(b *item.Item) bool {
	c.mu.RLock()
	defer c.mu.RUnlock()

	stored, ok := c.items[b.ID]
	if !ok {
		return false
	}
	path := c.backingFileLocked(stored)
	if path == "" {
		return false
	}
	current, err := etagOfFile(path)
	return err != nil || current != b.ETag() && current != c.written[b.ID]
}

// conflict is the refusal of a write against current, the etag of what backs
// the item: nil when the If-Match of the caller, if any, and the copy the
// change was built on, if it has an etag, both name that state.
func conflict(ifMatch, read, current string) *ETagMismatchError {
	switch {
	case ifMatch != "" && ifMatch != current:
		return &ETagMismatchError{Provided: ifMatch, Current: current}
	case read != "" && read != current:
		// The copy is behind the file; only a write without If-Match is retried.
		return &ETagMismatchError{Provided: read, Current: current, Implicit: ifMatch == ""}
	}
	return nil
}

// CheckIfMatch is the comparison Update makes, for a check before a write:
// ifMatch and prev, the item as the caller read it, must both name what backs
// the item. A refusal refreshes and publishes as that of Update does.
func (c *Core) CheckIfMatch(prev *item.Item, ifMatch string) error {
	// Deferred first, so it runs after the unlock.
	var events []ItemEvent
	defer func() { c.fanOut(events) }()
	defer c.lockForWrite()()

	stored, ok := c.items[prev.ID]
	if !ok {
		return c.notFoundLocked(prev.ID)
	}
	current := stored.ETag()
	if path := c.backingFileLocked(stored); path != "" {
		current, _ = etagOfFile(path) // "" for a file that is gone
	}
	if err := conflict(ifMatch, prev.ReadETag(), current); err != nil {
		var unread error
		if events, unread = c.refreshLocked(stored); unread != nil {
			return unread
		}
		return err
	}
	return nil
}

// checkSave refuses to write b to the main store while the file it goes to, or
// the one its item has now, cannot be read: another process may have renamed
// it, and writing the old name would put a stale file next to it.
func (c *Core) checkSave(b *item.Item) error {
	for i, rel := range [...]string{b.Path, c.mainPaths[b.ID]} {
		// Mostly the two are one file, which is read once.
		if rel == "" || i == 1 && rel == b.Path {
			continue
		}
		if err := c.checkOverwrite(filepath.Join(c.root, rel), ""); err != nil {
			return err
		}
	}
	return nil
}

// saveToDisk writes an item to the filesystem. An item that has a file in the
// main store goes there, also when the file was moved or b names another one: a
// second file would carry the same ID.
func (c *Core) saveToDisk(b *item.Item) error {
	if b.Path != "" {
		if file := c.findMainItemFile(b.ID); file != "" {
			rel, err := itemPath(c.root, file)
			if err != nil {
				return err
			}
			b.Path = rel
			_, b.Slug = item.ParseFilename(filepath.Base(file))
		}
	}

	// Determine the file path
	var path string
	if b.Path != "" {
		path = filepath.Join(c.root, b.Path)
	} else {
		filename := item.BuildFilename(b.ID, b.Slug)
		path = filepath.Join(c.root, filename)
		b.Path = filename
	}

	if err := c.checkSave(b); err != nil {
		return err
	}

	// Ensure parent directory exists
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return fmt.Errorf("creating directory: %w", err)
	}

	// Render and write
	content, err := b.Render()
	if err != nil {
		return err
	}

	if err := os.WriteFile(path, content, 0644); err != nil {
		return fmt.Errorf("writing file: %w", err)
	}
	b.SetContentETag(content)
	c.written[b.ID] = b.ReadETag()
	c.mainPaths[b.ID] = b.Path

	return nil
}

// saveToWorktree writes an item to the store directory inside a worktree.
func (c *Core) saveToWorktree(b *item.Item, worktreePath string) error {
	itemsDir := c.worktreeItemsDir(worktreePath)

	// Ensure the store directory exists in the worktree
	if err := os.MkdirAll(itemsDir, 0755); err != nil {
		return fmt.Errorf("creating worktree items dir: %w", err)
	}

	path := worktreeFile(itemsDir, b.ID, b.Slug)
	if err := c.checkOverwrite(path, worktreePath); err != nil {
		return err
	}

	content, err := b.Render()
	if err != nil {
		return err
	}

	if err := os.WriteFile(path, content, 0644); err != nil {
		return fmt.Errorf("writing worktree item: %w", err)
	}
	b.SetContentETag(content)
	c.written[b.ID] = b.ReadETag()

	return nil
}

// Delete moves an item into the trash (see trash.go) and removes the links
// that point at it. A short ID resolves under any allowed prefix
// (lif.prefix or lif.extra_prefixes). Only EmptyTrash removes files for good.
//
// A non-empty ifMatch is checked against the etag of the item file before any
// file changes, under the same lock on that file that Update takes, so a
// delete of an item that another process changed since the caller read it
// fails with an ETagMismatchError and leaves the item, its attachments and
// the linking items alone. A nil or empty ifMatch deletes without a check.
//
// The files move first and the links go second. The trash record names every
// link before the move, so a failure while the links go leaves a delete that
// Restore repairs. Once they are gone the record says what the files of the
// linking items held, which another process may have changed since this one
// read them. When the attachments cannot move and the item file cannot go back
// either, the item stays in the trash, from where Restore brings it back.
//
// Of an ID that several files carry, the file that goes is the one the item
// shows, the last in path order: it is the one the caller saw and the one
// ifMatch names. Another one takes over at once and subscribers get UPDATED, not
// DELETED. The links and the attachments belong to the ID, so they stay. When
// none of the others can be read, the delete is refused.
func (c *Core) Delete(id string, ifMatch *string) error {
	return c.DeleteIn(&DeleteRun{}, id, ifMatch)
}

// DeleteRun is a series of deletes, one command or one request, that reads the
// folders of the store only once. A file with the ID of a later delete that
// another process adds during the run is not seen by it. The zero value is ready.
type DeleteRun struct {
	files []string // the item files at the first delete
	read  bool
}

// DeleteIn is Delete as part of run.
func (c *Core) DeleteIn(run *DeleteRun, id string, ifMatch *string) error {
	c.mu.Lock()
	events := c.dropGoneWorktreesLocked()
	deleted, err := c.deleteLocked(run, id, ifMatch)
	events = append(events, c.takeVanishedLocked()...)
	var mismatch *ETagMismatchError
	if errors.As(err, &mismatch) {
		if full, resolveErr := c.resolveIDLocked(id); resolveErr == nil {
			// deleteLocked refused an unreadable file before it compared etags.
			refreshed, _ := c.refreshLocked(c.items[full])
			events = append(events, refreshed...)
		}
	}
	c.mu.Unlock()
	c.fanOut(append(events, deleted...))
	return err
}

// deleteLocked is DeleteIn with c.mu held for writing. It returns the event to
// publish once the file has left the store, also when removing the links failed
// afterwards.
func (c *Core) deleteLocked(run *DeleteRun, id string, ifMatch *string) ([]ItemEvent, error) {
	targetID, err := c.resolveIDLocked(id)
	if err != nil {
		return nil, err
	}
	targetItem := c.items[targetID]
	path := filepath.Join(c.root, targetItem.Path)

	// The item's own files have to be readable. A linking item that is not is
	// skipped with a warning when the links go.
	if err := c.movableLocked(targetItem); err != nil {
		return nil, err
	}

	// What moves to the trash is the main store's file, or the worktree's of an
	// item that only the worktree holds. If-Match is compared with the file that
	// backs the item, which for a linked item is the worktree's.
	backing := path
	linked := c.worktreeLinks[targetID] != ""
	if linked {
		backing = c.backingFileLocked(targetItem)
		trashedItem := targetItem.Clone()
		if rel := c.mainPaths[targetID]; rel != "" {
			trashedItem.Path, path = rel, filepath.Join(c.root, rel)
		} else {
			trashedItem.Path, path = filepath.Base(backing), backing
		}
		targetItem = trashedItem
	}
	next, err := c.nextFileLocked(run, targetID, path)
	if err != nil {
		return nil, err
	}

	if ifMatch != nil && *ifMatch != "" {
		if err := c.checkMoveETag(targetID, backing, *ifMatch); err != nil {
			return nil, err
		}
	}

	trashed, err := c.prepareTrashLocked(targetItem, next == "")
	if err != nil {
		return nil, err
	}
	attachments := ""
	if next == "" {
		attachments = filepath.Join(c.root, AttachmentsDir, targetID)
	}
	if err := trashed.moveIn(path, attachments); err != nil {
		if trashed.discard() {
			return nil, err
		}
		c.forgetItemLocked(targetID)
		return []ItemEvent{{Type: EventDeleted, ItemID: targetID}}, &PartialWriteError{Err: fmt.Errorf(
			"%s is in the trash without its attachments, and its file could not be put back (lif trash restore %s brings the item back): %w", targetID, targetID, err)}
	}

	if next != "" {
		delete(c.worktreeLinks, targetID)
		delete(c.dirty, targetID)
		if ev, ok := c.loadChangedLocked(next); ok {
			c.logWarn("%s was carried by several files: %s is in the trash, %s is the item now", targetID, targetItem.Path, ev.Item.Path)
			return []ItemEvent{ev}, nil
		}
		// Gone since nextFileLocked read it.
	}

	c.forgetItemLocked(targetID)
	deleted := []ItemEvent{{Type: EventDeleted, ItemID: targetID}}
	_, found, err := c.removeLinksToLocked(targetID)
	if werr := trashed.correctLinks(found); werr != nil {
		c.logWarn("failed to update the trash record of %s: %v", targetID, werr)
	}
	if err != nil {
		return deleted, &PartialWriteError{Err: fmt.Errorf("%s is in the trash, but not every link to it could be removed (restoring it repairs this): %w", targetID, err)}
	}
	return deleted, nil
}

// forgetItemLocked removes the item id, whose file has left the store, from
// memory and from the search index. Must be called with c.mu held.
func (c *Core) forgetItemLocked(id string) {
	c.removeItemLocked(id)
	delete(c.mainPaths, id)
	delete(c.worktreeLinks, id)
	delete(c.dirty, id)
	if c.searchIndex != nil {
		if err := c.searchIndex.DeleteItem(id); err != nil {
			c.logWarn("failed to remove item %s from search index: %v", id, err)
		}
	}
}

// nextFileLocked is the file that takes over the item id once path, the one it
// has now, is gone: the last readable one of the others, as in a load, or ""
// without another. It is an error when there are others and none can be read.
func (c *Core) nextFileLocked(run *DeleteRun, id, path string) (string, error) {
	if !run.read {
		run.files, run.read = c.itemFiles(), true
	}
	own, _ := os.Stat(path)
	next := ""
	var unreadable error
	for _, other := range filesOf(run.files, id) {
		// One file can answer to two names, on a disk that ignores case.
		if info, _ := os.Stat(other); !exists(other) || own != nil && os.SameFile(own, info) {
			continue
		}
		if err := c.checkOverwrite(other, ""); err != nil {
			unreadable = err
			continue
		}
		next = other
	}
	if next == "" {
		return "", unreadable
	}
	return next, nil
}

// checkMoveETag compares ifMatch with the etag of the item file under the lock
// on that file, as Update does, for a delete or a move into or out of the
// archive.
//
// ponytail: the lock ends before the files move, because Windows cannot rename
// a file that is open. Another process can write the file between this check
// and the move, and that write travels with the file; c.mu still holds back
// every writer of this process. Close the gap with a verify after the move if
// two processes ever move and edit the same item.
func (c *Core) checkMoveETag(id, path, ifMatch string) error {
	lock, err := lockItemFile(path)
	switch {
	case err == nil:
	case os.IsNotExist(err):
		return &ETagMismatchError{Provided: ifMatch}
	case errors.Is(err, filelock.ErrTimeout):
		return fmt.Errorf("item %s is locked by another process (waited %s): %w", id, itemLockTimeout, err)
	default:
		return fmt.Errorf("locking item %s: %w", id, fserr.Pathless(err))
	}
	defer lock.Release()
	content, err := lock.ReadFile(path)
	if os.IsNotExist(err) || errors.Is(err, filelock.ErrReplaced) {
		return &ETagMismatchError{Provided: ifMatch}
	}
	if err != nil {
		return fmt.Errorf("reading item %s: %w", id, fserr.Pathless(err))
	}
	if current := item.ETagOf(content); current != ifMatch {
		return &ETagMismatchError{Provided: ifMatch, Current: current}
	}
	return nil
}

// Archive moves the file of an item with an archive status into the archive
// directory. The content stays as it is, and so does the etag. An item that is
// archived already is left alone, without an error. A short ID resolves under
// any allowed prefix.
//
// The move is refused, and nothing changes, when the item has another status,
// has a version in a worktree, has no saved file, has a file that cannot be
// read, or when the archive holds a file of that name. A non-empty ifMatch must
// be the etag of the item file.
func (c *Core) Archive(id string, ifMatch *string) error {
	return c.move(id, true, ifMatch)
}

// Unarchive moves the file of an archived item back into the store directory,
// under the rules of Archive, the status one excepted. An item that is not
// archived is left alone, without an error.
func (c *Core) Unarchive(id string, ifMatch *string) error {
	return c.move(id, false, ifMatch)
}

// CheckArchive reports why Archive (archived true) or Unarchive (false) would
// refuse the item, without moving it. The etag is not part of it.
func (c *Core) CheckArchive(id string, archived bool) error {
	defer c.lockForWrite()()
	_, _, err := c.checkMoveLocked(id, archived)
	return err
}

// move is Archive and Unarchive.
func (c *Core) move(id string, archived bool, ifMatch *string) error {
	// Deferred first, so it runs after the unlock.
	var events []ItemEvent
	defer func() { c.fanOut(events) }()
	defer c.lockForWrite()()

	stored, newRelPath, err := c.checkMoveLocked(id, archived)
	if err != nil || newRelPath == "" {
		return err
	}
	oldPath := filepath.Join(c.root, stored.Path)
	if ifMatch != nil && *ifMatch != "" {
		if err := c.checkMoveETag(stored.ID, oldPath, *ifMatch); err != nil {
			var mismatch *ETagMismatchError
			if errors.As(err, &mismatch) {
				// checkMoveLocked refused an unreadable file already.
				events, _ = c.refreshLocked(stored)
			}
			return err
		}
	}

	newPath := filepath.Join(c.root, newRelPath)
	if err := os.MkdirAll(filepath.Dir(newPath), 0755); err != nil {
		return fmt.Errorf("creating archive directory: %w", fserr.Pathless(err))
	}
	if err := moveFile(oldPath, newPath); err != nil {
		way := "from"
		if archived {
			way = "to"
		}
		return fmt.Errorf("moving item %s archive: %w", way, fserr.Pathless(err))
	}

	stored.Path = newRelPath
	c.setItemLocked(stored.ID, stored)
	c.mainPaths[stored.ID] = newRelPath
	// Copy while the write lock is still held: fanOut runs unlocked, so a
	// copy taken there would race the writers it exists to protect.
	events = []ItemEvent{{Type: EventUpdated, Item: stored.Clone(), ItemID: stored.ID}}
	return nil
}

// checkMoveLocked holds the rules of both moves. newRelPath is where the file
// of stored goes, "" when the item is already where archived says.
func (c *Core) checkMoveLocked(id string, archived bool) (stored *item.Item, newRelPath string, err error) {
	stored, id, err = c.findItemLocked(id)
	if err != nil || IsArchivedPath(stored.Path) == archived {
		return stored, "", err
	}
	if err := c.movableLocked(stored); err != nil {
		return nil, "", err
	}
	if archived && c.config != nil && !c.config.IsArchiveStatus(stored.Status) {
		return nil, "", Invalid("only finished items can be archived: %s has status %s", id, stored.Status)
	}
	if wt := c.worktreeLinks[id]; wt != "" {
		return nil, "", Invalid("cannot move %s: it has changes in worktree %s, merge or remove that worktree first", id, filepath.Base(wt))
	}
	if c.dirty[id] || stored.Path == "" {
		return nil, "", Invalid("cannot move %s: it has not been saved to a file", id)
	}
	verb, newRelPath := "unarchive", filepath.Base(stored.Path)
	if archived {
		verb, newRelPath = "archive", ArchiveDir+"/"+newRelPath
	}
	switch _, err := os.Lstat(filepath.Join(c.root, newRelPath)); {
	case err == nil:
		return nil, "", Invalid("cannot %s %s: %w", verb, id, &NameTakenError{Path: newRelPath})
	case !errors.Is(err, fs.ErrNotExist):
		return nil, "", fmt.Errorf("cannot %s %s: %s: %w", verb, id, newRelPath, fserr.Pathless(err))
	}
	return stored, newRelPath, nil
}

// IsArchived returns true if the item with the given ID is in the archive.
// Supports short IDs (without prefix) if a prefix is configured.
func (c *Core) IsArchived(id string) bool {
	c.mu.RLock()
	defer c.mu.RUnlock()

	b, _, err := c.findItemLocked(id)
	if err != nil {
		return false
	}

	return IsArchivedPath(b.Path)
}

// IsArchivedPath returns true if the store-relative path lies in the archive
// directory.
func IsArchivedPath(path string) bool {
	return strings.HasPrefix(path, ArchiveDir+string(filepath.Separator)) ||
		strings.HasPrefix(path, ArchiveDir+"/")
}

// findItemLocked finds an item by ID, supporting short IDs.
// Must be called with lock held.
func (c *Core) findItemLocked(id string) (*item.Item, string, error) {
	full, err := c.resolveIDLocked(id)
	if err != nil {
		return nil, "", err
	}
	return c.items[full], full, nil
}

// Init creates the items directory if it doesn't exist, and writes a
// .gitignore to exclude generated content unless the directory has one: an
// existing .gitignore may hold the user's own rules.
func (c *Core) Init() error {
	if err := os.MkdirAll(c.root, 0755); err != nil {
		return err
	}
	return writeGitignore(c.root)
}

// FullPath returns the absolute path to an item file.
func (c *Core) FullPath(b *item.Item) string {
	return filepath.Join(c.root, b.Path)
}

// Close stops any active file watcher and cleans up resources.
func (c *Core) Close() error {
	// Stop worktree watchers first (outside main lock to avoid deadlock)
	c.UnwatchAllWorktrees()

	c.mu.Lock()
	defer c.mu.Unlock()

	// A build under way drops its result.
	c.indexBuild = nil

	// Close search index if open
	if c.searchIndex != nil {
		if err := c.searchIndex.Close(); err != nil {
			return err
		}
		c.searchIndex = nil
	}

	return c.unwatchLocked()
}

// ValidatePrefixConsistency checks if the configured prefix matches the actual
// prefixes present in loaded items. Returns an error message if a mismatch is found.
// If config prefix is empty, all loaded items must also have no prefix (or be unprefixed).
// If config prefix is set, all loaded items should start with that prefix or
// with an entry of lif.extra_prefixes; an ID belongs to the longest matching
// allowed prefix.
func (c *Core) ValidatePrefixConsistency() string {
	c.mu.RLock()
	defer c.mu.RUnlock()

	configPrefix := ""
	configKey := config.SectionKey
	if c.config != nil {
		configPrefix = c.config.Items.Prefix
		configKey = c.config.SectionKey()
	}
	extraNote := ""
	if allowed := c.config.AllowedPrefixes(); len(allowed) > 1 {
		extraNote = fmt.Sprintf(" (extra_prefixes: %v)", allowed[1:])
	}

	// Extract, for each loaded, non-archived item, the prefix it should be
	// grouped under. Archived items are historical/frozen (project memory,
	// cf. Archive()) and may carry a prefix that predates a rename or,
	// occasionally, belong to an item that was physically copied in from
	// another store; neither case is a live consistency defect of this
	// store, so archived items never contribute to the detected prefix set.
	//
	// An item is consistent iff an allowed prefix (lif.prefix or an entry of
	// lif.extra_prefixes) is a literal string prefix of its ID
	// (item.IDSuffix/RebrandID answer the same question for
	// `rename --prefix`); everything after that prefix, hyphens included, is
	// the suffix. So a matching item is always grouped under the longest
	// allowed prefix it carries, regardless of how many hyphens its
	// hand-authored semantic suffix contains (e.g. "SEL-login-errors" under
	// prefix "SEL-"). Only items that match no allowed prefix fall back to a
	// naive split at the last hyphen, purely to produce a readable label for
	// a foreign/legacy ID scheme we don't otherwise understand.
	prefixesSeen := make(map[string]bool)
	for itemID, b := range c.items {
		if IsArchivedPath(b.Path) {
			continue
		}
		if p, ok := c.config.PrefixOf(itemID); ok {
			if p == configPrefix {
				prefixesSeen[p] = true
			}
			continue // an extra-prefix item is allowed by configuration
		}
		parts := strings.Split(itemID, "-")
		if len(parts) > 1 {
			// Take everything except the last part as the prefix
			detectedPrefix := strings.Join(parts[:len(parts)-1], "-")
			if detectedPrefix != "" {
				prefixesSeen[detectedPrefix+"-"] = true
			}
		} else {
			// No dash, so no prefix
			prefixesSeen[""] = true
		}
	}

	// If no items loaded, no inconsistency
	if len(prefixesSeen) == 0 {
		return ""
	}

	// Check for mixed-prefix state
	if len(prefixesSeen) > 1 {
		var prefixes []string
		for p := range prefixesSeen {
			prefixes = append(prefixes, p)
		}
		slices.Sort(prefixes) // the text must not differ from call to call
		return fmt.Sprintf("mixed-prefix state detected: items have prefixes %v but config.%s.prefix is %q%s", prefixes, configKey, configPrefix, extraNote)
	}

	// Check if the single prefix matches the config
	var actualPrefix string
	for p := range prefixesSeen {
		actualPrefix = p
		break
	}

	if actualPrefix != configPrefix {
		return fmt.Sprintf("prefix mismatch: items have prefix %q but config.%s.prefix is %q%s", actualPrefix, configKey, configPrefix, extraNote)
	}

	return ""
}

// writeGitignore creates a .gitignore in the items directory to exclude
// conversation logs from version control. A .gitignore that is already there
// stays as it is: it may hold the user's own rules.
// Note: worktrees are stored outside the repo (in ~/.lif/worktrees/<project>/,
// or ~/.beans/worktrees/<project>/ for a project that already has that root).
func writeGitignore(itemsDir string) error {
	content := "# Generated by lif init\n.conversations/\n"
	f, err := os.OpenFile(filepath.Join(itemsDir, ".gitignore"), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0644)
	if os.IsExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	_, err = f.WriteString(content)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	return err
}

// migrateLegacyDirs renames old-style directories (worktrees/, conversations/)
// to their dot-prefixed equivalents (.worktrees/, .conversations/). Best-effort.
func (c *Core) migrateLegacyDirs() {
	for _, name := range []string{"worktrees", "conversations"} {
		oldPath := filepath.Join(c.root, name)
		newPath := filepath.Join(c.root, "."+name)
		if _, err := os.Stat(oldPath); err == nil {
			if _, err := os.Stat(newPath); os.IsNotExist(err) {
				_ = os.Rename(oldPath, newPath)
			}
		}
	}
}
