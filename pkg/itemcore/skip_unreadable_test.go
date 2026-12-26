package itemcore

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/fsnotify/fsnotify"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

func TestLoadGoesOnPastAnUnreadableFolder(t *testing.T) {
	_, root := setupTestCore(t)
	putFile(t, root, "sub/x-1--hidden.md", "title: Hidden\nstatus: todo\n", "")
	putFile(t, root, "x-2--child.md", "title: Child\nstatus: todo\nparent: x-1\n", "")
	folder := filepath.Join(root, "sub")
	open := New(root, config.DefaultWithPrefix("x-"))
	open.SetWarnWriter(nil)
	open.SkipUnreadable()
	if err := open.Load(); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(folder, 0); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(folder, 0o755) })
	if _, err := os.ReadDir(folder); err == nil {
		t.Skip("the folder stays readable here (running as root?)")
	}

	// Without the option, as for every command, the load fails.
	c := New(root, config.DefaultWithPrefix("x-"))
	c.SetWarnWriter(nil)
	if err := c.Load(); err == nil {
		t.Fatal("Load succeeded")
	}
	c = New(root, config.DefaultWithPrefix("x-"))
	c.SetWarnWriter(nil)
	c.SkipUnreadable()
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	if got := c.UnreadableFiles(); len(got) != 1 || got[0].File != "sub/" || got[0].ID != "" {
		t.Errorf("unreadable = %+v, want the folder", got)
	}
	// The item in the folder may be there: its link is not broken, and no repair takes it.
	if got := c.CheckAllLinks(); len(got.BrokenLinks) != 0 {
		t.Errorf("broken links %+v", got.BrokenLinks)
	}
	if n, err := c.FixBrokenLinks(); err != nil || n != 0 {
		t.Errorf("repair removed %d links: %v", n, err)
	}
	// A store that had the item keeps it over a reload.
	if err := open.Load(); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, open, "x-1").Title; got != "Hidden" {
		t.Errorf("title %q after the reload", got)
	}
}

func TestLoadGoesOnPastUnreadableFiles(t *testing.T) {
	_, root := setupTestCore(t)
	bad := putFile(t, root, "sub/x-1--bad.md", "", "")
	conflictFile(t, bad)
	putFile(t, root, "x-2--child.md", "title: Child\nstatus: todo\nparent: x-1\nblocked_by: [x-1, gone]\n", "")
	putFile(t, root, "attachments/x-1/note.txt", "", "")

	// Without the option, as for every command, the load fails.
	c := New(root, config.DefaultWithPrefix("x-"))
	c.SetWarnWriter(nil)
	if err := c.Load(); err == nil || !strings.Contains(err.Error(), "x-1--bad.md") {
		t.Fatalf("Load = %v, want an error that names the file", err)
	}

	c = New(root, config.DefaultWithPrefix("x-"))
	c.SetWarnWriter(nil)
	c.SkipUnreadable()
	for range 2 { // a reload, as after a rename, goes on too
		if err := c.Load(); err != nil {
			t.Fatal(err)
		}
	}
	if n := len(c.All()); n != 1 {
		t.Errorf("store holds %d items, want 1", n)
	}
	if files := c.UnreadableFiles(); len(files) != 1 || files[0].ID != "x-1" || files[0].ConflictLine != 3 {
		t.Errorf("UnreadableFiles = %+v, want the file with its conflict line", files)
	}

	// The item is not there, and a write says why.
	for _, id := range []string{"x-1", "1"} {
		_, err := c.Get(id)
		if !errors.Is(err, ErrNotFound) {
			t.Errorf("Get(%s) = %v, want ErrNotFound", id, err)
		}
		wantRefusal(t, c, err, bad)
	}
	wantRefusal(t, c, c.Update(&item.Item{ID: "x-1", Title: "mine", Status: "todo"}, nil), bad)
	wantRefusal(t, c, c.Delete("x-1", nil), bad)
	wantRefusal(t, c, c.CheckReadable("x-1"), bad)

	// What points at it is not broken, and a repair leaves it alone.
	if broken := c.CheckAllLinks().BrokenLinks; len(broken) != 1 || broken[0].Target != "gone" {
		t.Errorf("BrokenLinks = %+v, want only the one to gone", broken)
	}
	if orphans, err := c.OrphanAttachments(); err != nil || len(orphans) != 0 {
		t.Errorf("OrphanAttachments = %v, %v, want none", orphans, err)
	}
	if _, err := c.FixBrokenLinks(); err != nil {
		t.Fatal(err)
	}
	if b := mustGet(t, c, "x-2"); b.Parent != "x-1" || !slices.Equal(b.BlockedBy, []string{"x-1"}) {
		t.Errorf("after the repair: parent %q, blocked_by %v", b.Parent, b.BlockedBy)
	}

	// Resolved: the watcher brings the item.
	c.watching, c.done = true, make(chan struct{})
	writeItemFile(t, bad, "resolved")
	c.handleChanges(map[string]fsnotify.Op{bad: fsnotify.Write})
	if got := mustGet(t, c, "x-1").Title; got != "resolved" || len(c.UnreadableFiles()) != 0 {
		t.Errorf("title %q, unreadable %v", got, c.UnreadableFiles())
	}

	// A reload over a file that broke since keeps the last known state.
	conflictFile(t, bad)
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, c, "x-1").Title; got != "resolved" {
		t.Errorf("title %q after the reload, want the last known one", got)
	}
}
