package itemcore

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

func linkToNothing(t *testing.T, path string) {
	t.Helper()
	if err := os.Symlink(filepath.Join(t.TempDir(), "gone"), path); err != nil {
		t.Skipf("no symbolic links here: %v", err)
	}
}

// A link that leads nowhere is a file that cannot be read, not one that vanished
// while the store was loaded.
func TestLoadGoesOnPastADanglingLink(t *testing.T) {
	_, root := setupTestCore(t)
	bad := filepath.Join(root, "x-1--gone.md")
	linkToNothing(t, bad)
	putFile(t, root, "x-2--a.md", "title: A\nstatus: todo\n", "")

	c := New(root, config.Default())
	c.SetWarnWriter(nil)
	if err := c.Load(); err == nil || errors.Is(err, fs.ErrNotExist) || !strings.Contains(err.Error(), "x-1--gone.md") {
		t.Errorf("Load = %v, want an error that names the link", err)
	}
	c.SkipUnreadable()
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	if files := c.UnreadableFiles(); len(files) != 1 || files[0].ID != "x-1" || !strings.Contains(files[0].Reason, "link") {
		t.Errorf("UnreadableFiles = %+v, want the link", files)
	}
	mustGet(t, c, "x-2")
	wantRefusal(t, c, c.Update(&item.Item{ID: "x-1", Title: "mine", Status: "todo"}, nil), bad)
}

// A file that a link to nothing replaces while the store runs keeps its item, and
// a write does not go through the link.
func TestWatcherReportsADanglingLink(t *testing.T) {
	c, file := threeItemStore(t)
	c.watching, c.done = true, make(chan struct{}) // handleChanges is called by hand
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	linkToNothing(t, file)
	c.handleChanges(map[string]fsnotify.Op{file: fsnotify.Remove | fsnotify.Create})
	wantStore(t, c, "old")
	if files := c.UnreadableFiles(); len(files) != 1 || files[0].ID != "tp-aaaa" {
		t.Errorf("UnreadableFiles = %+v, want the link", files)
	}
	wantRefusal(t, c, c.Update(mustGet(t, c, "tp-aaaa"), nil), file)
}

// Editors put files with a leading dot beside the one they edit; they are none of
// the store's, for the commands as well.
func TestStoreSkipsDotFiles(t *testing.T) {
	c, file := threeItemStore(t)
	root := filepath.Dir(file)
	linkToNothing(t, filepath.Join(root, ".#tp-aaaa--a.md"))
	hidden := filepath.Join(root, ".tp-dddd--a.md")
	if err := os.WriteFile(hidden, []byte("---\ntitle: [\n---\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	wantStore(t, c, "old")

	if err := c.StartWatching(); err != nil {
		t.Fatal(err)
	}
	ch, stop := c.Subscribe()
	defer stop()
	writeItemFile(t, hidden, "hidden")
	writeItemFile(t, file, "new")
	deadline := time.After(5 * time.Second)
	for mustGet(t, c, "tp-aaaa").Title != "new" {
		select {
		case events := <-ch:
			for _, e := range events {
				if e.ItemID != "tp-aaaa" {
					t.Errorf("event for %s, want none of the dot file", e.ItemID)
				}
			}
		case <-deadline:
			t.Fatal("the change of the item file did not arrive")
		}
	}
	wantStore(t, c, "new")
}
