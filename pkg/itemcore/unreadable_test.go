package itemcore

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/rierek/lif/pkg/config"
)

func writeItemFile(t *testing.T, path, title string) {
	t.Helper()
	if err := os.WriteFile(path, []byte("---\ntitle: "+title+"\nstatus: todo\n---\n"), 0644); err != nil {
		t.Fatal(err)
	}
}

// A folder of the store that cannot be listed stops the start, and the message
// says which one and what to do.
func TestLoadNamesTheFolderItCannotList(t *testing.T) {
	c, root := setupTestCore(t)
	putFile(t, root, "sub/x-1--hidden.md", "title: Hidden\nstatus: todo\n", "")
	folder := filepath.Join(c.Root(), "sub")
	if err := os.Chmod(folder, 0); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(folder, 0o755) })
	if _, err := os.ReadDir(folder); err == nil {
		t.Skip("the folder stays readable here (running as root?)")
	}
	for _, skip := range []bool{false, true} {
		if skip {
			c.SkipUnreadable()
		}
		err := c.Load()
		if err == nil || !strings.Contains(err.Error(), "make it readable, then start again") || !strings.Contains(err.Error(), folder) {
			t.Errorf("Load (skip unreadable files: %v) = %v, want the folder and what to do", skip, err)
		}
	}
}

func conflictFile(t *testing.T, path string) {
	t.Helper()
	content := "---\ntitle: A\n<<<<<<< HEAD\nstatus: todo\n=======\nstatus: completed\n>>>>>>> other\n---\n"
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
}

// threeItemStore returns a loaded store and the file of its item tp-aaaa.
func threeItemStore(t *testing.T) (*Core, string) {
	t.Helper()
	root := filepath.Join(t.TempDir(), ".lif")
	if err := os.MkdirAll(root, 0755); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"tp-aaaa", "tp-bbbb", "tp-cccc"} {
		writeItemFile(t, filepath.Join(root, id+"--a.md"), "old")
	}
	c := New(root, config.Default())
	c.SetWarnWriter(nil)
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	return c, filepath.Join(root, "tp-aaaa--a.md")
}

func wantStore(t *testing.T, c *Core, title string) {
	t.Helper()
	if n := len(c.All()); n != 3 {
		t.Fatalf("store holds %d items, want 3", n)
	}
	b, err := c.Get("tp-aaaa")
	if err != nil || b.Title != title {
		t.Fatalf("tp-aaaa = %+v, %v, want title %q", b, err, title)
	}
}

// wantRefusal checks that err names file relative to the store.
func wantRefusal(t *testing.T, c *Core, err error, file string) {
	t.Helper()
	name, relErr := filepath.Rel(c.Root(), file)
	if relErr != nil {
		t.Fatal(relErr)
	}
	if err == nil || !strings.Contains(err.Error(), "cannot read "+name+",") || strings.Contains(err.Error(), c.Root()) {
		t.Errorf("error = %v, want one naming %s relative to the store", err, name)
	}
}

func TestReloadKeepsStoreWhenAFileIsUnreadable(t *testing.T) {
	c, file := threeItemStore(t)
	conflictFile(t, file)

	err := c.ReloadItem("tp-aaaa")
	want := "cannot read tp-aaaa--a.md, nothing was written: the file holds unresolved Git conflict markers (line 3). Resolve them in the file, then try again."
	if err == nil || err.Error() != want {
		t.Errorf("ReloadItem() = %v, want %q", err, want)
	}
	// Any other broken file keeps the parser's text.
	if err := os.WriteFile(file, []byte("---\ntitle: [\n---\n"), 0644); err != nil {
		t.Fatal(err)
	}
	err = c.ReloadItem("tp-aaaa")
	wantRefusal(t, c, err, file)
	if err != nil && (!strings.Contains(err.Error(), "parsing front matter") || strings.Contains(err.Error(), "conflict")) {
		t.Errorf("ReloadItem() = %v, want the parse error", err)
	}
	wantStore(t, c, "old")
	// A whole reload fails too, and keeps what was there.
	if err := c.Load(); err == nil {
		t.Error("Load() = nil, want an error")
	}
	wantStore(t, c, "old")
}

func TestWriteRefusedUntilFileIsReadableAgain(t *testing.T) {
	c, file := threeItemStore(t)
	c.watching, c.done = true, make(chan struct{}) // handleChanges is called by hand
	conflictFile(t, file)
	c.handleChanges(map[string]fsnotify.Op{file: fsnotify.Write})

	b, err := c.Get("tp-aaaa")
	if err != nil {
		t.Fatal(err)
	}
	b.Title = "mine"
	err = c.Update(b, nil)
	var mismatch *ETagMismatchError
	if errors.As(err, &mismatch) {
		t.Errorf("Update() = %v, want no retry", err)
	}
	wantRefusal(t, c, err, file)
	wantStore(t, c, "old")

	writeItemFile(t, file, "resolved")
	c.handleChanges(map[string]fsnotify.Op{file: fsnotify.Write})
	wantStore(t, c, "resolved")
}

func TestWatcherKeepsItemMovedToAnUnreadableFile(t *testing.T) {
	c, file := threeItemStore(t)
	c.watching, c.done = true, make(chan struct{})
	moved := filepath.Join(filepath.Dir(file), "tp-aaaa--b.md")
	if err := os.Rename(file, moved); err != nil {
		t.Fatal(err)
	}
	conflictFile(t, moved)
	c.handleChanges(map[string]fsnotify.Op{file: fsnotify.Rename, moved: fsnotify.Create})
	wantStore(t, c, "old")

	// Saving the stale copy would recreate the old file next to the new one.
	b, _ := c.Get("tp-aaaa")
	wantRefusal(t, c, c.Update(b, nil), moved)
	if _, err := os.Stat(file); !os.IsNotExist(err) {
		t.Errorf("stat %s = %v, want not exist", file, err)
	}

	writeItemFile(t, moved, "resolved")
	c.handleChanges(map[string]fsnotify.Op{moved: fsnotify.Write})
	wantStore(t, c, "resolved")
}

func TestWatcherDropsItemWhoseUnreadableFileIsRemoved(t *testing.T) {
	c, file := threeItemStore(t)
	c.watching, c.done = true, make(chan struct{})
	moved := filepath.Join(filepath.Dir(file), "tp-aaaa--b.md")
	if err := os.Rename(file, moved); err != nil {
		t.Fatal(err)
	}
	conflictFile(t, moved)
	c.handleChanges(map[string]fsnotify.Op{file: fsnotify.Rename, moved: fsnotify.Create})
	if err := os.Remove(moved); err != nil {
		t.Fatal(err)
	}
	c.handleChanges(map[string]fsnotify.Op{moved: fsnotify.Remove})

	if b, err := c.Get("tp-aaaa"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get() = %+v, %v, want ErrNotFound", b, err)
	}
}

func TestSaveRefusesAfterTheFileMovedAndCannotBeRead(t *testing.T) {
	c, file := threeItemStore(t)
	c.watching, c.done = true, make(chan struct{})
	b, _ := c.Get("tp-aaaa")
	b.Title = "runtime"
	if err := c.Update(b, nil, WithPersist(false)); err != nil {
		t.Fatal(err)
	}
	moved := filepath.Join(filepath.Dir(file), "tp-aaaa--b.md")
	if err := os.Rename(file, moved); err != nil {
		t.Fatal(err)
	}
	conflictFile(t, moved)
	c.handleChanges(map[string]fsnotify.Op{file: fsnotify.Rename, moved: fsnotify.Create})

	wantRefusal(t, c, c.SaveItem("tp-aaaa"), moved)
	_, err := c.SaveDirty()
	wantRefusal(t, c, err, moved)
	if _, err := os.Stat(file); !os.IsNotExist(err) {
		t.Errorf("stat %s = %v, want not exist", file, err)
	}
}

func TestMovesRefuseAnUnreadableMainFileOfALinkedItem(t *testing.T) {
	moves := map[string]struct {
		archived bool
		move     func(c *Core, id string) error
	}{
		"archive":   {false, func(c *Core, id string) error { return c.Archive(id, nil) }},
		"unarchive": {true, func(c *Core, id string) error { return c.Unarchive(id, nil) }},
	}
	for name, tc := range moves {
		t.Run(name, func(t *testing.T) {
			c, id, mainFile, _ := linkedItem(t)
			if tc.archived {
				// Archive refuses a linked item, so the main file moves by hand.
				rel := filepath.Join(ArchiveDir, filepath.Base(mainFile))
				if err := os.MkdirAll(filepath.Join(c.Root(), ArchiveDir), 0o755); err != nil {
					t.Fatal(err)
				}
				if err := os.Rename(mainFile, filepath.Join(c.Root(), rel)); err != nil {
					t.Fatal(err)
				}
				c.items[id].Path, c.mainPaths[id] = rel, rel
				mainFile = filepath.Join(c.Root(), rel)
			}
			conflictFile(t, mainFile)

			wantRefusal(t, c, tc.move(c, id), mainFile)
			if _, err := os.Stat(mainFile); err != nil {
				t.Errorf("the unreadable file moved: %v", err)
			}
		})
	}
}

func TestReloadItemSaysNothingWhenNothingChanged(t *testing.T) {
	c, _ := threeItemStore(t)
	events, unsubscribe := c.Subscribe()
	defer unsubscribe()

	if err := c.ReloadItem("tp-aaaa"); err != nil {
		t.Fatal(err)
	}
	select {
	case got := <-events:
		t.Errorf("events = %+v, want none", got)
	default:
	}
}

func TestSaveDirtySavesNothingWhileAFileIsUnreadable(t *testing.T) {
	c, file := threeItemStore(t)
	for _, id := range []string{"tp-aaaa", "tp-bbbb", "tp-cccc"} {
		b, _ := c.Get(id)
		b.Title = "runtime"
		if err := c.Update(b, nil, WithPersist(false)); err != nil {
			t.Fatal(err)
		}
	}
	conflictFile(t, file)

	// The order of the saves is random: enough rounds to hit every one.
	for range 20 {
		n, err := c.SaveDirty()
		if n != 0 {
			t.Fatalf("SaveDirty() saved %d items before it refused", n)
		}
		wantRefusal(t, c, err, file)
	}
}

func TestReloadItemFollowsARenamedFile(t *testing.T) {
	c, file := threeItemStore(t)
	if _, err := c.Search("old"); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	writeItemFile(t, filepath.Join(filepath.Dir(file), "tp-aaaa--b.md"), "renamed")

	if err := c.ReloadItem("tp-aaaa"); err != nil {
		t.Fatal(err)
	}
	wantStore(t, c, "renamed")
	found, err := c.Search("renamed")
	if err != nil || len(found) != 1 || found[0].Path != "tp-aaaa--b.md" {
		t.Errorf("Search() = %v, %v, want the renamed file", found, err)
	}
}

func TestSaveItemRefusesToOverwriteAnUnreadableFile(t *testing.T) {
	c, file := threeItemStore(t)
	b, _ := c.Get("tp-aaaa")
	b.Title = "runtime"
	if err := c.Update(b, nil, WithPersist(false)); err != nil {
		t.Fatal(err)
	}
	conflictFile(t, file)
	before, _ := os.ReadFile(file)

	wantRefusal(t, c, c.SaveItem("tp-aaaa"), file)
	if after, _ := os.ReadFile(file); string(after) != string(before) {
		t.Errorf("file changed to %q", after)
	}
}

// A file of a watched worktree is recorded under the worktree's name, and leaves
// the record with the watch.
func TestUnreadableWorktreeFileIsRecordedWhileWatched(t *testing.T) {
	core, _ := setupTestCore(t)
	wtDir := t.TempDir()
	wtItems := filepath.Join(wtDir, config.DefaultStoreDir)
	if err := os.MkdirAll(wtItems, 0755); err != nil {
		t.Fatal(err)
	}
	conflictFile(t, filepath.Join(wtItems, "wt-1--x.md"))

	if err := core.WatchWorktreeItems(wtDir); err != nil {
		t.Fatal(err)
	}
	got := core.UnreadableFiles()
	if len(got) != 1 || got[0].File != "wt-1--x.md" || got[0].Worktree != filepath.Base(wtDir) || got[0].ConflictLine == 0 {
		t.Fatalf("UnreadableFiles() = %+v, want wt-1--x.md of the worktree", got)
	}
	core.UnwatchWorktreeItems(wtDir)
	if got := core.UnreadableFiles(); len(got) != 0 {
		t.Errorf("UnreadableFiles() after unwatch = %+v, want none", got)
	}
}

// nextBatch waits for subscribers to be told of something.
func nextBatch(t *testing.T, events <-chan []ItemEvent, what string) {
	t.Helper()
	select {
	case <-events:
	case <-time.After(2 * time.Second):
		t.Fatalf("no batch after %s", what)
	}
}

// The watch of a worktree records a file that breaks while it runs, forgets it
// when the file is repaired or removed, and says so each time.
func TestUnreadableWorktreeFileFollowsTheWatch(t *testing.T) {
	core, _ := setupTestCore(t)
	wtDir := t.TempDir()
	wtItems := filepath.Join(wtDir, config.DefaultStoreDir)
	if err := os.MkdirAll(wtItems, 0755); err != nil {
		t.Fatal(err)
	}
	if err := core.WatchWorktreeItems(wtDir); err != nil {
		t.Fatal(err)
	}
	defer core.UnwatchWorktreeItems(wtDir)
	events, unsubscribe := core.Subscribe()
	defer unsubscribe()
	path := filepath.Join(wtItems, "wt-1--x.md")
	until := func(what string, want int) {
		t.Helper()
		for nextBatch(t, events, what); len(core.UnreadableFiles()) != want; nextBatch(t, events, what) {
		}
	}

	conflictFile(t, path)
	until("the conflict", 1)
	writeItemFile(t, path, "new")
	until("the repair", 0)
	conflictFile(t, path)
	until("the second conflict", 1)
	// Only batches of the removal count from here.
	for quiet := false; !quiet; {
		select {
		case <-events:
		case <-time.After(300 * time.Millisecond):
			quiet = true
		}
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	until("the removal", 0)
	conflictFile(t, path) // the same failure again is news once more
	until("the conflict after the removal", 1)
}

// A directory move sends no event per file: an archive moved away still tells of
// the unreadable file it held, which no item stood for.
func TestMovedArchiveDropsItsUnreadableFile(t *testing.T) {
	core, file := threeItemStore(t)
	root := filepath.Dir(file)
	archive := filepath.Join(root, ArchiveDir)
	if err := os.MkdirAll(archive, 0755); err != nil {
		t.Fatal(err)
	}
	if err := core.StartWatching(); err != nil {
		t.Fatal(err)
	}
	defer core.Unwatch()
	events, unsubscribe := core.Subscribe()
	defer unsubscribe()

	conflictFile(t, filepath.Join(archive, "tp-zzzz--x.md"))
	for nextBatch(t, events, "the conflict"); len(core.UnreadableFiles()) != 1; nextBatch(t, events, "the conflict") {
	}
	if err := os.Rename(archive, filepath.Join(t.TempDir(), "gone")); err != nil {
		t.Fatal(err)
	}
	nextBatch(t, events, "the move")
}
