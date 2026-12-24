package itemcore

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// outsideDir is a folder beside the store that a trash operation must never touch.
func outsideDir(t *testing.T, c *Core) string {
	t.Helper()
	dir := filepath.Join(filepath.Dir(c.Root()), "outside")
	if err := os.MkdirAll(filepath.Join(dir, "victim"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "victim", "keep.txt"), []byte("keep"), 0644); err != nil {
		t.Fatal(err)
	}
	// A folder with a valid record makes the planted trash look like a real one.
	plant := filepath.Join(dir, "tp-aaaa")
	if err := os.MkdirAll(plant, 0755); err != nil {
		t.Fatal(err)
	}
	rec, _ := json.Marshal(TrashEntry{ID: "tp-aaaa", Title: "Planted", Type: "task", DeletedAt: time.Now(), Path: "tp-aaaa--target.md"})
	os.WriteFile(filepath.Join(plant, trashMetaFile), rec, 0644)
	os.WriteFile(filepath.Join(plant, "tp-aaaa--target.md"), []byte(trItem), 0644)
	return dir
}

func TestTrash_symlinkedRootIsRefused(t *testing.T) {
	c := newTrashCore(t)
	out := outsideDir(t, c)
	if err := os.Symlink(out, trashPath(c)); err != nil {
		t.Skipf("no symlinks here: %v", err)
	}

	if err := c.Delete("tp-bbbb", nil); err == nil {
		t.Error("Delete went through a symlinked .trash")
	}
	if _, err := os.Stat(filepath.Join(c.Root(), "tp-bbbb--blocker.md")); err != nil {
		t.Errorf("the refused delete moved the item: %v", err)
	}
	if _, err := c.Trashed(); err == nil {
		t.Error("Trashed read through a symlinked .trash")
	}
	if _, _, err := c.Restore("tp-aaaa"); err == nil {
		t.Error("Restore read through a symlinked .trash")
	}
	if _, err := c.EmptyTrash(nil); err == nil {
		t.Error("EmptyTrash went through a symlinked .trash")
	}
	if err := c.PurgeTrashed("tp-aaaa"); err == nil {
		t.Error("PurgeTrashed went through a symlinked .trash")
	}
	for _, p := range []string{
		filepath.Join(out, "victim", "keep.txt"),
		filepath.Join(out, "tp-aaaa", trashMetaFile),
	} {
		if _, err := os.Stat(p); err != nil {
			t.Errorf("%s was touched: %v", p, err)
		}
	}
}

func TestEmptyTrash_sweepSkipsLinksAndDotFolders(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-bbbb", nil); err != nil {
		t.Fatal(err)
	}
	out := outsideDir(t, c)
	if err := os.Symlink(filepath.Join(out, "victim"), trashPath(c, "link")); err != nil {
		t.Skipf("no symlinks here: %v", err)
	}
	os.MkdirAll(trashPath(c, ".hidden"), 0755)
	os.MkdirAll(trashPath(c, "tp-orphan"), 0755) // no trash.json: a leftover

	if _, err := c.EmptyTrash(nil); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(out, "victim", "keep.txt")); err != nil {
		t.Errorf("the sweep followed a link: %v", err)
	}
	if _, err := os.Stat(trashPath(c, ".hidden")); err != nil {
		t.Errorf("the sweep removed a dot folder: %v", err)
	}
	if _, err := os.Stat(trashPath(c, "tp-orphan")); !os.IsNotExist(err) {
		t.Error("the leftover folder stayed")
	}
}

// rewriteRecord changes the trash.json of id.
func rewriteRecord(t *testing.T, c *Core, id string, edit func(*TrashEntry)) {
	t.Helper()
	p := trashPath(c, id, trashMetaFile)
	data, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	var e TrashEntry
	if err := json.Unmarshal(data, &e); err != nil {
		t.Fatal(err)
	}
	edit(&e)
	data, _ = json.Marshal(e)
	if err := os.WriteFile(p, data, 0644); err != nil {
		t.Fatal(err)
	}
}

func TestRestore_refusesAnUnsafeRecord(t *testing.T) {
	cases := map[string]func(c *Core, e *TrashEntry){
		"path climbs out of the store":      func(c *Core, e *TrashEntry) { e.Path = "../tp-aaaa--target.md" },
		"absolute path":                     func(c *Core, e *TrashEntry) { e.Path = filepath.Join(filepath.Dir(c.Root()), "tp-aaaa--target.md") },
		"path inside the trash":             func(c *Core, e *TrashEntry) { e.Path = TrashDir + "/tp-aaaa--target.md" },
		"path inside the trash, other case": func(c *Core, e *TrashEntry) { e.Path = ".TRASH/tp-aaaa--target.md" },
		"path inside the trash, dot first":  func(c *Core, e *TrashEntry) { e.Path = "./.trash/tp-aaaa--target.md" },
		"path inside the trash, dot dot":    func(c *Core, e *TrashEntry) { e.Path = "a/../.trash/tp-aaaa--target.md" },
		"path of another ID":                func(c *Core, e *TrashEntry) { e.Path = "tp-bbbb--blocker.md" },
		"not an item file":                  func(c *Core, e *TrashEntry) { e.Path = "tp-aaaa--target.txt" },
	}
	for name, edit := range cases {
		t.Run(name, func(t *testing.T) {
			c := newTrashCore(t)
			if err := c.Delete("tp-aaaa", nil); err != nil {
				t.Fatal(err)
			}
			rewriteRecord(t, c, "tp-aaaa", func(e *TrashEntry) { edit(c, e) })
			if _, _, err := c.Restore("tp-aaaa"); err == nil {
				t.Fatal("Restore accepted the record")
			}
			if _, err := os.Stat(filepath.Join(filepath.Dir(c.Root()), "tp-aaaa--target.md")); !os.IsNotExist(err) {
				t.Errorf("a file appeared outside the store: %v", err)
			}
			if _, err := os.Stat(trashPath(c, "tp-aaaa", "tp-aaaa--target.md")); err != nil {
				t.Errorf("the refused restore moved the trashed file: %v", err)
			}
		})
	}
}

func TestRestore_refusesALinkedItemFile(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	secret := filepath.Join(filepath.Dir(c.Root()), "secret.md")
	os.WriteFile(secret, []byte("secret"), 0644)
	file := trashPath(c, "tp-aaaa", "tp-aaaa--target.md")
	os.Remove(file)
	if err := os.Symlink(secret, file); err != nil {
		t.Skipf("no symlinks here: %v", err)
	}
	if _, _, err := c.Restore("tp-aaaa"); err == nil {
		t.Fatal("Restore moved a symlink into the store")
	}
}

func TestEmptyTrash_cutoffIsInclusiveAndSparesLaterDeletes(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	// What a list showed: the newest deletion on it is the cutoff.
	shown := trashedOf(t, c)
	cut := shown[0].DeletedAt
	time.Sleep(5 * time.Millisecond)
	if err := c.Delete("tp-bbbb", nil); err != nil { // deleted after the list was made
		t.Fatal(err)
	}

	n, err := c.EmptyTrash(&cut)
	if err != nil || n != 1 {
		t.Fatalf("EmptyTrash(cut) = %d, %v; want 1 (the item on the cut itself goes)", n, err)
	}
	if _, err := os.Stat(trashPath(c, "tp-bbbb", "tp-bbbb--blocker.md")); err != nil {
		t.Errorf("an item deleted after the cutoff went with the list: %v", err)
	}
}

func TestDelete_publishesDeleted(t *testing.T) {
	c := newTrashCore(t)
	events, unsub := c.Subscribe()
	defer unsub()
	if err := c.Delete("tp-bbbb", nil); err != nil {
		t.Fatal(err)
	}
	deadline := time.After(2 * time.Second)
	for {
		select {
		case batch := <-events:
			for _, ev := range batch {
				if ev.Type == EventDeleted && ev.ItemID == "tp-bbbb" {
					return
				}
			}
		case <-deadline:
			t.Fatal("no DELETED event for the deleted item")
		}
	}
}

func TestTrash_aTrashedIDStaysTaken(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	if _, err := c.PlanRenameID("tp-bbbb", "tp-aaaa"); err == nil || !strings.Contains(err.Error(), "trash") {
		t.Errorf("PlanRenameID onto a trashed ID = %v, want a collision", err)
	}

	// The same ID comes back by another road (a pull): a second delete is refused
	// and the trash entry stays as it is.
	os.WriteFile(filepath.Join(c.Root(), "tp-aaaa--again.md"), []byte(trItem), 0644)
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	if err := c.Delete("tp-aaaa", nil); err == nil || !strings.Contains(err.Error(), "already holds") {
		t.Fatalf("second Delete = %v, want a refusal", err)
	}
	if _, err := os.Stat(trashPath(c, "tp-aaaa", "tp-aaaa--target.md")); err != nil {
		t.Errorf("the refused delete changed the trash: %v", err)
	}
	if _, err := os.Stat(filepath.Join(c.Root(), "tp-aaaa--again.md")); err != nil {
		t.Errorf("the refused delete moved the live file: %v", err)
	}
}

func TestPurgeTrashed(t *testing.T) {
	c := newTrashCore(t)
	for _, id := range []string{"tp-aaaa", "tp-bbbb"} {
		if err := c.Delete(id, nil); err != nil {
			t.Fatal(err)
		}
	}
	os.MkdirAll(trashPath(c, "tp-orphan"), 0755) // a leftover with no record

	if err := c.PurgeTrashed("aaaa"); err != nil { // short ID
		t.Fatal(err)
	}
	if err := c.PurgeTrashed("tp-orphan"); err != nil {
		t.Fatalf("PurgeTrashed(leftover) = %v", err)
	}
	if err := c.PurgeTrashed("tp-zzzz"); err == nil {
		t.Error("PurgeTrashed of an unknown ID succeeded")
	}
	if got := trashedOf(t, c); len(got) != 1 || got[0].ID != "tp-bbbb" {
		t.Errorf("trash after purging = %v, want only tp-bbbb", got)
	}
}

func TestRestore_skipsLinksThatWouldCloseACycle(t *testing.T) {
	c := newTestCore(t, "tp-", map[string]string{
		"tp-xxxx--x.md": "---\n# tp-xxxx\ntitle: X\nstatus: todo\ntype: task\nblocked_by:\n    - tp-yyyy\n---\n",
		"tp-wwww--w.md": "---\n# tp-wwww\ntitle: W\nstatus: todo\ntype: task\nblocked_by:\n    - tp-xxxx\n---\n",
		"tp-yyyy--y.md": "---\n# tp-yyyy\ntitle: Y\nstatus: todo\ntype: task\n---\n",
	})
	if err := c.Delete("tp-xxxx", nil); err != nil {
		t.Fatal(err)
	}
	// While X is away, Y starts to wait for W: W (waits for X) -> X (waits for Y) -> Y (waits for W).
	y, _ := c.Get("tp-yyyy")
	y.AddBlockedBy("tp-wwww")
	if err := c.saveToDisk(y); err != nil {
		t.Fatal(err)
	}
	if err := c.ReloadItem("tp-yyyy"); err != nil {
		t.Fatal(err)
	}

	_, notRestored, err := c.Restore("tp-xxxx")
	if err != nil {
		t.Fatal(err)
	}
	if !containsLink(notRestored, RemovedLink{From: "tp-wwww", Kind: "blocked_by"}) {
		t.Errorf("notRestored = %v, want W's blocked_by link", notRestored)
	}
	if w, _ := c.Get("tp-wwww"); w.IsBlockedBy("tp-xxxx") {
		t.Error("the link that closes a cycle was re-added")
	}
}

func TestRestore_skipsAParentThatTheTypeRulesRefuse(t *testing.T) {
	c := newTestCore(t, "tp-", map[string]string{
		"tp-pppp--p.md": "---\n# tp-pppp\ntitle: P\nstatus: todo\ntype: task\n---\n",
		"tp-kkkk--k.md": "---\n# tp-kkkk\ntitle: K\nstatus: todo\ntype: task\nparent: tp-pppp\n---\n",
	})
	// A task under a task is a hand-made state that the type rules refuse.
	if err := c.Delete("tp-pppp", nil); err != nil {
		t.Fatal(err)
	}
	_, notRestored, err := c.Restore("tp-pppp")
	if err != nil {
		t.Fatal(err)
	}
	if !containsLink(notRestored, RemovedLink{From: "tp-kkkk", Kind: "parent"}) {
		t.Errorf("notRestored = %v, want K's parent link", notRestored)
	}
	if k, _ := c.Get("tp-kkkk"); k.Parent != "" {
		t.Errorf("parent = %q, want none", k.Parent)
	}
}

func TestRestore_dropsLinksToItemsThatAreGone(t *testing.T) {
	c := newTestCore(t, "tp-", map[string]string{
		"tp-eeee--e.md": "---\n# tp-eeee\ntitle: E\nstatus: todo\ntype: epic\n---\n",
		"tp-tttt--t.md": "---\n# tp-tttt\ntitle: T\nstatus: todo\ntype: task\nparent: tp-eeee\nblocked_by:\n    - tp-bbbb\n---\n",
		"tp-bbbb--b.md": "---\n# tp-bbbb\ntitle: B\nstatus: todo\ntype: task\n---\n",
	})
	if err := c.Delete("tp-tttt", nil); err != nil {
		t.Fatal(err)
	}
	// The parent and the blocker go while T is in the trash.
	for _, id := range []string{"tp-eeee", "tp-bbbb"} {
		if err := c.Delete(id, nil); err != nil {
			t.Fatal(err)
		}
		if err := c.PurgeTrashed(id); err != nil {
			t.Fatal(err)
		}
	}
	b, notRestored, err := c.Restore("tp-tttt")
	if err != nil {
		t.Fatal(err)
	}
	if b.Parent != "" || len(b.BlockedBy) != 0 {
		t.Errorf("restored item still points at gone items: parent=%q blocked_by=%v", b.Parent, b.BlockedBy)
	}
	// From is the restored item, To the item that is gone.
	if !containsLink(notRestored, RemovedLink{From: "tp-tttt", Kind: "parent", To: ptr("tp-eeee")}) ||
		!containsLink(notRestored, RemovedLink{From: "tp-tttt", Kind: "blocked_by", To: ptr("tp-bbbb")}) {
		t.Errorf("notRestored = %v, want T's parent and blocked_by links with their targets", notRestored)
	}
}

func ptr(s string) *string { return &s }

func TestRestore_keepsLinksToItemsInTheTrash(t *testing.T) {
	c := newTestCore(t, "tp-", map[string]string{
		"tp-pppp--p.md": "---\n# tp-pppp\ntitle: P\nstatus: todo\ntype: epic\n---\n",
		"tp-cccc--c.md": "---\n# tp-cccc\ntitle: C\nstatus: todo\ntype: task\nparent: tp-pppp\n---\n",
	})
	for _, id := range []string{"tp-cccc", "tp-pppp"} {
		if err := c.Delete(id, nil); err != nil {
			t.Fatal(err)
		}
	}
	if _, lost, err := c.Restore("tp-cccc"); err != nil || len(lost) != 0 {
		t.Fatalf("Restore C: lost=%v err=%v, want the link kept: P is in the trash, not gone", lost, err)
	}
	if _, _, err := c.Restore("tp-pppp"); err != nil {
		t.Fatal(err)
	}
	if got, _ := c.Get("tp-cccc"); got.Parent != "tp-pppp" {
		t.Errorf("parent of C = %q, want tp-pppp", got.Parent)
	}
}

func TestRestore_refusesALinkedParentFolder(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	out := outsideDir(t, c)
	if err := os.Symlink(out, filepath.Join(c.Root(), "sub")); err != nil {
		t.Skipf("no symlinks here: %v", err)
	}
	rewriteRecord(t, c, "tp-aaaa", func(e *TrashEntry) { e.Path = "sub/tp-aaaa--target.md" })
	if _, _, err := c.Restore("tp-aaaa"); err == nil {
		t.Fatal("Restore went through a linked folder")
	}
	if _, err := os.Stat(filepath.Join(out, "tp-aaaa--target.md")); !os.IsNotExist(err) {
		t.Errorf("a file appeared outside the store: %v", err)
	}
}

func TestDelete_keepsTheItemRecoverableWhenALinkCannotBeRemoved(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("file modes do not block writes here")
	}
	c := newTrashCore(t)
	// The waiter links to the target; its file is read-only, so the link cannot be removed.
	waiter := filepath.Join(c.Root(), "tp-dddd--waiter.md")
	if err := os.Chmod(waiter, 0444); err != nil {
		t.Fatal(err)
	}
	if f, err := os.OpenFile(waiter, os.O_WRONLY, 0); err == nil {
		f.Close()
		t.Skip("the file is writable anyway (running as root?)")
	}
	err := c.Delete("tp-aaaa", nil)
	if err == nil || !strings.Contains(err.Error(), "in the trash") {
		t.Fatalf("Delete err = %v, want one that says the item is in the trash", err)
	}
	if _, gone := c.Get("tp-aaaa"); gone == nil {
		t.Error("the item is still in memory after the move")
	}
	if _, serr := os.Stat(trashPath(c, "tp-aaaa", trashMetaFile)); serr != nil {
		t.Fatalf("the record is gone: %v", serr)
	}
	// Restore repairs the link.
	if err := os.Chmod(waiter, 0644); err != nil {
		t.Fatal(err)
	}
	if _, _, err := c.Restore("tp-aaaa"); err != nil {
		t.Fatal(err)
	}
	if w, _ := c.Get("tp-dddd"); len(w.BlockedBy) != 1 || w.BlockedBy[0] != "tp-aaaa" {
		t.Errorf("blocked_by of the waiter = %v, want the link back", w.BlockedBy)
	}
}

func TestRestore_afterADeleteTheWatcherHasNotSeenYet(t *testing.T) {
	c := newTrashCore(t)
	stale, err := c.Get("tp-aaaa")
	if err != nil {
		t.Fatal(err)
	}
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	// Another process deleted the file; this core still holds the item.
	c.mu.Lock()
	c.setItemLocked(stale.ID, stale)
	c.mainPaths[stale.ID] = stale.Path
	c.mu.Unlock()

	if _, _, err := c.Restore("tp-aaaa"); err != nil {
		t.Fatalf("Restore refused an item whose file is gone from disk: %v", err)
	}
	if _, err := os.Stat(filepath.Join(c.Root(), stale.Path)); err != nil {
		t.Errorf("the item file is not back: %v", err)
	}
}

func TestRestore_stillRefusesAnItemWhoseFileIsThere(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	// A new item takes the ID with a file of its own.
	other := filepath.Join(c.Root(), "tp-aaaa--other.md")
	if err := os.WriteFile(other, []byte("---\n# tp-aaaa\ntitle: Other\nstatus: todo\ntype: epic\n---\n"), 0644); err != nil {
		t.Fatal(err)
	}
	if _, _, err := c.Restore("tp-aaaa"); !errors.Is(err, ErrRestoreConflict) {
		t.Fatalf("err = %v, want a restore conflict", err)
	}
}

func TestRestore_doesNotWriteBackALinkingItemThatIsGone(t *testing.T) {
	c := newTrashCore(t)
	stale, err := c.Get("tp-cccc")
	if err != nil {
		t.Fatal(err)
	}
	stale = stale.Clone()
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	// The child is deleted by another process; this core still holds it.
	if err := c.Delete("tp-cccc", nil); err != nil {
		t.Fatal(err)
	}
	c.mu.Lock()
	c.setItemLocked(stale.ID, stale)
	c.mainPaths[stale.ID] = stale.Path
	c.mu.Unlock()

	events, unsub := c.Subscribe()
	defer unsub()
	_, notRestored, err := c.Restore("tp-aaaa")
	if err != nil {
		t.Fatal(err)
	}
	if !sawEvent(events, EventDeleted, "tp-cccc") {
		t.Error("no DELETED event for the linking item that was dropped")
	}
	if !containsLink(notRestored, RemovedLink{From: "tp-cccc", Kind: "parent"}) {
		t.Errorf("notRestored = %v, want the child's parent link", notRestored)
	}
	if _, err := os.Stat(filepath.Join(c.Root(), stale.Path)); !os.IsNotExist(err) {
		t.Errorf("the deleted child was written back into the store: %v", err)
	}
	if !c.inTrash("tp-cccc") {
		t.Error("the child left the trash")
	}
}

// sawEvent waits briefly for an event of the type for id.
func sawEvent(events <-chan []ItemEvent, typ EventType, id string) bool {
	deadline := time.After(2 * time.Second)
	for {
		select {
		case batch := <-events:
			for _, ev := range batch {
				if ev.Type == typ && ev.ItemID == id {
					return true
				}
			}
		case <-deadline:
			return false
		}
	}
}

func TestDelete_doesNotWriteBackALinkingItemThatIsGone(t *testing.T) {
	c := newTrashCore(t)
	got, err := c.Get("tp-cccc")
	if err != nil {
		t.Fatal(err)
	}
	stale := got.Clone()
	// Another process deletes the child (it links to tp-aaaa as its parent).
	if err := os.Remove(filepath.Join(c.Root(), stale.Path)); err != nil {
		t.Fatal(err)
	}
	events, unsub := c.Subscribe()
	defer unsub()
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(c.Root(), stale.Path)); !os.IsNotExist(err) {
		t.Errorf("Delete wrote the deleted child back: %v", err)
	}
	if !sawEvent(events, EventDeleted, "tp-cccc") {
		t.Error("no DELETED event for the child that was dropped")
	}
	if _, err := c.Get("tp-cccc"); err == nil {
		t.Error("the child is still in memory")
	}
}

func TestDropVanished_leavesRenamedFilesAndWorktreeCopies(t *testing.T) {
	c := newTrashCore(t)
	// A rename by another process: the old path is gone, the ID has a file under a new name.
	old := filepath.Join(c.Root(), "tp-cccc--child.md")
	if err := os.Rename(old, filepath.Join(c.Root(), "tp-cccc--renamed.md")); err != nil {
		t.Fatal(err)
	}
	// A worktree copy: the item in memory is the worktree's, the main file may be missing.
	if err := os.Remove(filepath.Join(c.Root(), "tp-dddd--waiter.md")); err != nil {
		t.Fatal(err)
	}
	c.mu.Lock()
	c.dirty["tp-dddd"] = true
	renamed := c.dropVanishedLocked("tp-cccc")
	overlaid := c.dropVanishedLocked("tp-dddd")
	c.mu.Unlock()
	if renamed {
		t.Error("a renamed file was taken for a delete")
	}
	if overlaid {
		t.Error("an item overlaid by a worktree was dropped")
	}
	// And one whose file is really gone is dropped.
	if err := os.Remove(filepath.Join(c.Root(), "tp-bbbb--blocker.md")); err != nil {
		t.Fatal(err)
	}
	c.mu.Lock()
	gone := c.dropVanishedLocked("tp-bbbb")
	c.mu.Unlock()
	if !gone {
		t.Error("an item whose file is gone was kept")
	}
}
