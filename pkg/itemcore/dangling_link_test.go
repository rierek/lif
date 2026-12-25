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

// The lock that Emacs puts beside a file with unsaved changes is no item file.
func TestStoreSkipsEmacsLocks(t *testing.T) {
	c, file := threeItemStore(t)
	lock := filepath.Join(filepath.Dir(file), ".#tp-aaaa--a.md")
	linkToNothing(t, lock)
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	wantStore(t, c, "old")
	if err := os.Remove(lock); err != nil {
		t.Fatal(err)
	}

	if err := c.StartWatching(); err != nil {
		t.Fatal(err)
	}
	ch, stop := c.Subscribe()
	defer stop()
	linkToNothing(t, lock)
	writeItemFile(t, file, "new")
	deadline := time.After(5 * time.Second)
	for mustGet(t, c, "tp-aaaa").Title != "new" {
		select {
		case events := <-ch:
			for _, e := range events {
				if e.ItemID != "tp-aaaa" {
					t.Errorf("event for %s, want none of the lock", e.ItemID)
				}
			}
		case <-deadline:
			t.Fatal("the change of the item file did not arrive")
		}
	}
	wantStore(t, c, "new")
	if files := c.UnreadableFiles(); len(files) != 0 {
		t.Errorf("UnreadableFiles = %+v, want none", files)
	}
}

// lif init in ~/.dotfiles gives the prefix .dotfiles-, so item files can start
// with a dot.
func TestStoreWithADotPrefix(t *testing.T) {
	const prefix = ".dotfiles-"
	root := filepath.Join(t.TempDir(), ".lif")
	putFile(t, root, prefix+"ab12--a.md", "title: A\nstatus: todo\n", "")
	open := func() *Core {
		t.Helper()
		c := New(root, config.DefaultWithPrefix(prefix))
		c.SetWarnWriter(nil)
		if err := c.Load(); err != nil {
			t.Fatal(err)
		}
		return c
	}
	c := open()
	made := &item.Item{Slug: "b", Title: "B", Status: "todo", Parent: prefix + "ab12"}
	if err := c.Create(made); err != nil {
		t.Fatal(err)
	}
	b := mustGet(t, c, "ab12")
	b.Status = "completed"
	if err := c.Update(b, nil); err != nil {
		t.Fatal(err)
	}
	plan, err := c.PlanRenameID(prefix+"ab12", prefix+"cd34")
	if err != nil {
		t.Fatal(err)
	}
	if err := c.ApplyRename(plan); err != nil {
		t.Fatal(err)
	}
	wantFiles(t, root, prefix+"cd34--a.md", made.Path)

	c = open()
	if got := mustGet(t, c, "cd34"); got.Status != "completed" || mustGet(t, c, made.ID).Parent != got.ID || len(c.All()) != 2 {
		t.Errorf("after a reload: %+v and %d items", got, len(c.All()))
	}

	// The watcher takes such files, too.
	if err := c.StartWatching(); err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	ch, stop := c.Subscribe()
	defer stop()
	putFile(t, root, prefix+"ef56--c.md", "title: C\nstatus: todo\n", "")
	select {
	case events := <-ch:
		if len(events) != 1 || events[0].ItemID != prefix+"ef56" {
			t.Errorf("events = %+v, want the new item", events)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the watcher did not report the new file")
	}
}
