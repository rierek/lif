package itemcore

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

const (
	trItem   = "---\n# tp-aaaa\ntitle: Target\nstatus: todo\ntype: epic\n---\nBody.\n"
	trChild  = "---\n# tp-cccc\ntitle: Child\nstatus: todo\ntype: task\nparent: tp-aaaa\n---\n"
	trBlock  = "---\n# tp-bbbb\ntitle: Blocker\nstatus: todo\ntype: task\nblocking:\n    - tp-aaaa\n---\n"
	trWaiter = "---\n# tp-dddd\ntitle: Waiter\nstatus: todo\ntype: task\nblocked_by:\n    - tp-aaaa\n---\n"
)

func newTrashCore(t *testing.T) *Core {
	t.Helper()
	c := newTestCore(t, "tp-", map[string]string{
		"tp-aaaa--target.md":  trItem,
		"tp-bbbb--blocker.md": trBlock,
		"tp-cccc--child.md":   trChild,
		"tp-dddd--waiter.md":  trWaiter,
	})
	writeAttachment(t, c, "tp-aaaa", "DESIGN.md", "# Design\n")
	return c
}

func trashPath(c *Core, parts ...string) string {
	return filepath.Join(append([]string{c.Root(), TrashDir}, parts...)...)
}

func TestDelete_movesIntoTrash(t *testing.T) {
	c := newTrashCore(t)
	before := time.Now().UTC().Add(-time.Second)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	for _, p := range []string{
		trashPath(c, "tp-aaaa", "tp-aaaa--target.md"),
		trashPath(c, "tp-aaaa", "attachments", "DESIGN.md"),
		trashPath(c, "tp-aaaa", "trash.json"),
	} {
		if _, err := os.Stat(p); err != nil {
			t.Errorf("trash lacks %s: %v", p, err)
		}
	}
	for _, p := range []string{
		filepath.Join(c.Root(), "tp-aaaa--target.md"),
		filepath.Join(c.Root(), AttachmentsDir, "tp-aaaa"),
	} {
		if _, err := os.Stat(p); !os.IsNotExist(err) {
			t.Errorf("%s still in the store: %v", p, err)
		}
	}
	gi, err := os.ReadFile(trashPath(c, ".gitignore"))
	if err != nil || string(gi) != "*\n" {
		t.Errorf("trash .gitignore = %q, %v; want \"*\\n\"", gi, err)
	}

	entries := trashedOf(t, c)
	if len(entries) != 1 {
		t.Fatalf("Trashed() = %v, want one entry", entries)
	}
	e := entries[0]
	if e.ID != "tp-aaaa" || e.Title != "Target" || e.Type != "epic" || e.Path != "tp-aaaa--target.md" || e.DeletedAt.Before(before) {
		t.Errorf("entry = %+v", e)
	}
	want := []RemovedLink{{From: "tp-bbbb", Kind: "blocking"}, {From: "tp-cccc", Kind: "parent"}, {From: "tp-dddd", Kind: "blocked_by"}}
	if len(e.Links) != len(want) {
		t.Fatalf("entry links = %v, want %v", e.Links, want)
	}
	for i := range want {
		if e.Links[i] != want[i] {
			t.Errorf("link %d = %v, want %v", i, e.Links[i], want[i])
		}
	}
}

func TestTrash_gitignoreInAnExistingTrashFolder(t *testing.T) {
	c := newTrashCore(t)
	if err := os.MkdirAll(trashPath(c), 0755); err != nil {
		t.Fatal(err)
	}
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(trashPath(c, ".gitignore")); err != nil {
		t.Errorf("trash folder created earlier got no .gitignore: %v", err)
	}
}

func TestTrash_notLoadedAndIDNotReused(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	if err := c.Load(); err != nil {
		t.Fatalf("Load: %v", err)
	}
	for _, b := range c.All() {
		if b.ID == "tp-aaaa" {
			t.Fatal("Load read the trashed item")
		}
	}
	if _, err := c.Get("tp-aaaa"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get of a trashed item = %v, want ErrNotFound", err)
	}
	c.mu.Lock()
	taken := c.suffixTakenLocked("tp-", "aaaa")
	c.mu.Unlock()
	if !taken {
		t.Error("ID of a trashed item is free for a new item")
	}
}

func TestRestore_bringsBackFileAttachmentsAndLinks(t *testing.T) {
	c := newTrashCore(t)
	events, unsub := c.Subscribe()
	defer unsub()
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	// The waiter is deleted meanwhile; the child takes another parent.
	if err := c.Delete("tp-dddd", nil); err != nil {
		t.Fatal(err)
	}

	b, notRestored, err := c.Restore("aaaa") // short ID
	if err != nil {
		t.Fatalf("Restore: %v", err)
	}
	if b.ID != "tp-aaaa" || b.Title != "Target" {
		t.Errorf("restored %+v", b)
	}
	if _, err := os.Stat(filepath.Join(c.Root(), "tp-aaaa--target.md")); err != nil {
		t.Errorf("file not back: %v", err)
	}
	if _, err := os.Stat(filepath.Join(c.Root(), AttachmentsDir, "tp-aaaa", "DESIGN.md")); err != nil {
		t.Errorf("attachment not back: %v", err)
	}
	if _, err := os.Stat(trashPath(c, "tp-aaaa")); !os.IsNotExist(err) {
		t.Errorf("trash folder left behind: %v", err)
	}
	blocker, _ := c.Get("tp-bbbb")
	child, _ := c.Get("tp-cccc")
	if !blocker.IsBlocking("tp-aaaa") || child.Parent != "tp-aaaa" {
		t.Errorf("links not re-added: blocking=%v parent=%q", blocker.Blocking, child.Parent)
	}
	// The re-added links are on disk, not only in memory.
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	if child, _ = c.Get("tp-cccc"); child.Parent != "tp-aaaa" {
		t.Errorf("parent link not written to disk, got %q", child.Parent)
	}
	if len(notRestored) != 1 || notRestored[0] != (RemovedLink{From: "tp-dddd", Kind: "blocked_by"}) {
		t.Errorf("notRestored = %v, want the link of the deleted waiter", notRestored)
	}

	var created bool
	deadline := time.After(2 * time.Second)
	for !created {
		select {
		case batch := <-events:
			for _, ev := range batch {
				if ev.Type == EventCreated && ev.ItemID == "tp-aaaa" && ev.Item != nil {
					created = true
				}
			}
		case <-deadline:
			t.Fatal("no CREATED event for the restored item")
		}
	}
}

func TestRestore_keepsAnotherParent(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	child, _ := c.Get("tp-cccc")
	child.Parent = "tp-bbbb"
	if err := c.Update(child, nil); err != nil {
		t.Fatal(err)
	}
	_, notRestored, err := c.Restore("tp-aaaa")
	if err != nil {
		t.Fatal(err)
	}
	child, _ = c.Get("tp-cccc")
	if child.Parent != "tp-bbbb" {
		t.Errorf("restore overwrote the new parent: %q", child.Parent)
	}
	if !containsLink(notRestored, RemovedLink{From: "tp-cccc", Kind: "parent"}) {
		t.Errorf("notRestored = %v, want the parent link", notRestored)
	}
}

func ptrEq(a, b *string) bool { return a == nil && b == nil || a != nil && b != nil && *a == *b }

func containsLink(ls []RemovedLink, l RemovedLink) bool {
	for _, x := range ls {
		if x.From == l.From && x.Kind == l.Kind && ptrEq(x.To, l.To) {
			return true
		}
	}
	return false
}

func TestRestore_refusesWhenIDOrPathInUse(t *testing.T) {
	for name, occupy := range map[string]func(c *Core){
		"file at the old path": func(c *Core) {
			// a file of that name can.
			os.WriteFile(filepath.Join(c.Root(), "tp-aaaa--target.md"), []byte("x"), 0644)
		},
		"ID": func(c *Core) {
			os.WriteFile(filepath.Join(c.Root(), "tp-aaaa--other-slug.md"), []byte(trItem), 0644)
		},
		"attachments": func(c *Core) { writeAttachment(t, c, "tp-aaaa", "new.md", "n") },
	} {
		t.Run(name, func(t *testing.T) {
			c := newTrashCore(t)
			if err := c.Delete("tp-aaaa", nil); err != nil {
				t.Fatal(err)
			}
			occupy(c)
			_, _, err := c.Restore("tp-aaaa")
			if !errors.Is(err, ErrRestoreConflict) {
				t.Fatalf("Restore = %v, want ErrRestoreConflict", err)
			}
			for _, p := range []string{
				trashPath(c, "tp-aaaa", "tp-aaaa--target.md"),
				trashPath(c, "tp-aaaa", "attachments", "DESIGN.md"),
				trashPath(c, "tp-aaaa", "trash.json"),
			} {
				if _, err := os.Stat(p); err != nil {
					t.Errorf("a refused restore changed the trash: %v", err)
				}
			}
			blocker, _ := c.Get("tp-bbbb")
			if blocker.IsBlocking("tp-aaaa") {
				t.Error("a refused restore re-added a link")
			}
		})
	}
}

func TestRestore_unknownID(t *testing.T) {
	c := newTrashCore(t)
	if _, _, err := c.Restore("tp-aaaa"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Restore of an item not in the trash = %v, want ErrNotFound", err)
	}
}

func TestEmptyTrash(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	time.Sleep(5 * time.Millisecond)
	cut := time.Now()
	time.Sleep(5 * time.Millisecond)
	if err := c.Delete("tp-bbbb", nil); err != nil {
		t.Fatal(err)
	}

	n, err := c.EmptyTrash(&cut)
	if err != nil || n != 1 {
		t.Fatalf("EmptyTrash(before) = %d, %v; want 1", n, err)
	}
	if _, err := os.Stat(trashPath(c, "tp-aaaa")); !os.IsNotExist(err) {
		t.Error("older item survived emptying")
	}
	if _, err := os.Stat(trashPath(c, "tp-bbbb", "tp-bbbb--blocker.md")); err != nil {
		t.Errorf("newer item went with the older ones: %v", err)
	}

	n, err = c.EmptyTrash(nil)
	if err != nil || n != 1 {
		t.Fatalf("EmptyTrash(nil) = %d, %v; want 1", n, err)
	}
	if got := trashedOf(t, c); len(got) != 0 {
		t.Errorf("trash not empty: %v", got)
	}
	if _, err := os.Stat(trashPath(c, "tp-bbbb")); !os.IsNotExist(err) {
		t.Error("files of an emptied item left behind")
	}
}

// trashedOf lists the trash and fails the test on an error.
func trashedOf(t *testing.T, c *Core) []TrashEntry {
	t.Helper()
	got, err := c.Trashed()
	if err != nil {
		t.Fatalf("Trashed: %v", err)
	}
	return got
}
