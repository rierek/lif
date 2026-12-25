package itemcore

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/fsnotify/fsnotify"
)

// itemFiles lists the item files of the store, relative to it, with slashes,
// sorted.
func itemFiles(t *testing.T, root string) []string {
	t.Helper()
	var files []string
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() && d.Name() == TrashDir {
			return filepath.SkipDir
		}
		if filepath.Ext(path) == ".md" {
			rel, _ := filepath.Rel(root, path)
			files = append(files, filepath.ToSlash(rel))
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(files)
	return files
}

func wantFiles(t *testing.T, root string, want ...string) {
	t.Helper()
	slices.Sort(want)
	if got := itemFiles(t, root); !slices.Equal(got, want) {
		t.Errorf("files = %v, want %v", got, want)
	}
}

func moveStoreFile(t *testing.T, root, from, to string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(filepath.Join(root, to)), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(filepath.Join(root, from), filepath.Join(root, to)); err != nil {
		t.Fatal(err)
	}
}

// eventsOf returns the types of the events for id that ch holds.
func eventsOf(ch <-chan []ItemEvent, id string) []EventType {
	var types []EventType
	for len(ch) > 0 {
		for _, e := range <-ch {
			if e.ItemID == id {
				types = append(types, e.Type)
			}
		}
	}
	return types
}

// The places a file can be moved to while the watcher has not said so yet.
var movedTo = []string{"archive/x-1--a.md", "x/x-1--a.md", "a/b/x-1--a.md", "a/b/x-1--renamed.md"}

const linkedFront = "title: A\nstatus: completed\nparent: x-2\n"

func movedStore(t *testing.T, to string) (*Core, string, <-chan []ItemEvent) {
	t.Helper()
	c, root := setupTestCore(t)
	putFile(t, root, "x-1--a.md", linkedFront, "")
	putFile(t, root, "x-2--b.md", "title: B\nstatus: todo\ntype: epic\n", "")
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	ch, stop := c.Subscribe()
	t.Cleanup(stop)
	moveStoreFile(t, root, "x-1--a.md", to)
	return c, root, ch
}

func TestDeleteKeepsOneFileOfAMovedLinkingItem(t *testing.T) {
	for _, to := range movedTo {
		t.Run(to, func(t *testing.T) {
			c, root, ch := movedStore(t, to)
			if err := c.Delete("x-2", nil); err != nil {
				t.Fatal(err)
			}
			wantFiles(t, root, to)
			if b := mustGet(t, freshCore(t, root), "x-1"); b.Parent != "" {
				t.Errorf("parent after the delete = %q", b.Parent)
			}

			// The restore puts the link back into the file where it is.
			if _, lost, err := c.Restore("x-2"); err != nil || len(lost) != 0 {
				t.Fatalf("Restore: %v, not restored %v", err, lost)
			}
			wantFiles(t, root, to, "x-2--b.md")
			if b := mustGet(t, freshCore(t, root), "x-1"); b.Parent != "x-2" {
				t.Errorf("parent after the restore = %q", b.Parent)
			}
			if got := eventsOf(ch, "x-1"); slices.Contains(got, EventDeleted) {
				t.Errorf("events of the moved item = %v", got)
			}
		})
	}
}

// The move comes between the delete and the restore.
func TestRestoreKeepsOneFileOfAMovedLinkingItem(t *testing.T) {
	c, root := setupTestCore(t)
	putFile(t, root, "x-1--a.md", linkedFront, "")
	putFile(t, root, "x-2--b.md", "title: B\nstatus: todo\ntype: epic\n", "")
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	if err := c.Delete("x-2", nil); err != nil {
		t.Fatal(err)
	}
	moveStoreFile(t, root, "x-1--a.md", "a/b/x-1--a.md")
	if _, lost, err := c.Restore("x-2"); err != nil || len(lost) != 0 {
		t.Fatalf("Restore: %v, not restored %v", err, lost)
	}
	wantFiles(t, root, "a/b/x-1--a.md", "x-2--b.md")
}

func TestRefusedWriteToAMovedItemIsAnUpdate(t *testing.T) {
	for _, to := range movedTo {
		t.Run(to, func(t *testing.T) {
			c, root, ch := movedStore(t, to)
			b := mustGet(t, c, "x-1")
			etag := b.ETag()
			b.Title = "mine"
			var mismatch *ETagMismatchError
			if err := c.Update(b, &etag); !errors.As(err, &mismatch) {
				t.Fatalf("Update = %v, want an etag mismatch", err)
			}
			if got := eventsOf(ch, "x-1"); !slices.Equal(got, []EventType{EventUpdated}) {
				t.Errorf("events = %v, want one update", got)
			}
			if got := mustGet(t, c, "x-1").Path; filepath.ToSlash(got) != to {
				t.Errorf("path = %s, want %s", got, to)
			}
			b = mustGet(t, c, "x-1")
			b.Title = "mine"
			if err := c.Update(b, &etag); err != nil {
				t.Fatal(err)
			}
			wantFiles(t, root, to, "x-2--b.md")
		})
	}
}

// A new folder is not watched, so the watcher sees only that the file left.
func TestWatcherFollowsAFileIntoANewFolder(t *testing.T) {
	for _, to := range movedTo {
		t.Run(to, func(t *testing.T) {
			c, root, ch := movedStore(t, to)
			c.watching, c.done = true, make(chan struct{}) // handleChanges is called by hand
			c.handleChanges(map[string]fsnotify.Op{filepath.Join(root, "x-1--a.md"): fsnotify.Rename})
			if got := eventsOf(ch, "x-1"); !slices.Equal(got, []EventType{EventUpdated}) {
				t.Errorf("events = %v, want one update", got)
			}
			if got := mustGet(t, c, "x-1").Path; filepath.ToSlash(got) != to {
				t.Errorf("path = %s, want %s", got, to)
			}
		})
	}
}

// An unsaved change of a moved item goes to the file where it is.
func TestSaveOfAnUnsavedItemFollowsItsFile(t *testing.T) {
	c, root, _ := movedStore(t, "a/b/x-1--a.md")
	b := mustGet(t, c, "x-1")
	b.Title = "mine"
	if err := c.Update(b, nil, WithPersist(false)); err != nil {
		t.Fatal(err)
	}
	if err := c.SaveItem("x-1"); err != nil {
		t.Fatal(err)
	}
	wantFiles(t, root, "a/b/x-1--a.md", "x-2--b.md")
	if got := mustGet(t, freshCore(t, root), "x-1").Title; got != "mine" {
		t.Errorf("title = %q, want the change", got)
	}
}

// A file in a folder that goes takes its item along, whatever separates the
// folders in the paths of the system.
func TestWatcherDropsAnItemWhoseFileInAFolderIsGone(t *testing.T) {
	c, root := setupTestCore(t)
	file := putFile(t, root, "a/b/x-1--a.md", "title: A\nstatus: todo\n", "")
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	ch, stop := c.Subscribe()
	defer stop()
	c.watching, c.done = true, make(chan struct{}) // handleChanges is called by hand
	c.mainPaths["x-1"] = "a/b/x-1--a.md"           // slashes, on Windows too
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	c.handleChanges(map[string]fsnotify.Op{file: fsnotify.Remove})
	if got := eventsOf(ch, "x-1"); !slices.Equal(got, []EventType{EventDeleted}) {
		t.Errorf("events = %v, want one delete", got)
	}
}
