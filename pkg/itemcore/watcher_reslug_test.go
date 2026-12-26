package itemcore

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/rierek/lif/pkg/config"
)

// drainEvents returns what is queued on ch right now.
func drainEvents(ch <-chan []ItemEvent) []ItemEvent {
	var all []ItemEvent
	for {
		select {
		case b := <-ch:
			all = append(all, b...)
		default:
			return all
		}
	}
}

func assertNoDeleted(t *testing.T, evs []ItemEvent, id string) {
	t.Helper()
	for _, ev := range evs {
		if ev.ItemID == id && ev.Type == EventDeleted {
			t.Fatalf("item %s: published DELETED, want none", id)
		}
	}
}

func startedCore(t *testing.T) (*Core, <-chan []ItemEvent) {
	t.Helper()
	core, _ := setupTestCore(t)
	if err := core.StartWatching(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { core.Unwatch() })
	ch, unsub := core.Subscribe()
	t.Cleanup(unsub)
	return core, ch
}

func assertItemAt(t *testing.T, core *Core, id, rel string) {
	t.Helper()
	got, err := core.Get(id)
	if err != nil {
		t.Fatalf("item %s lost: %v", id, err)
	}
	if got.Path != rel {
		t.Fatalf("item %s path = %q, want %q", id, got.Path, rel)
	}
	found, err := core.Search("before")
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range found {
		if f.ID == id {
			return
		}
	}
	t.Fatalf("item %s missing from the search index", id)
}

// A title edit re-slugs the file, so one debounce batch holds the gone old
// path and the new path of the same item. The result and the events must not
// depend on the order the batch map is walked in: no DELETED, item kept.
func TestHandleChangesReslugKeepsItem(t *testing.T) {
	core, ch := startedCore(t)

	for i := range 50 {
		id := fmt.Sprintf("r%d", i)
		b := createTestItem(t, core, id, "before", "todo")
		oldPath := filepath.Join(core.Root(), b.Path)
		newPath := filepath.Join(core.Root(), id+"--after.md")
		if err := os.Rename(oldPath, newPath); err != nil {
			t.Fatal(err)
		}
		drainEvents(ch)

		core.handleChanges(map[string]fsnotify.Op{oldPath: fsnotify.Rename, newPath: fsnotify.Create})

		assertNoDeleted(t, drainEvents(ch), id)
		assertItemAt(t, core, id, id+"--after.md")
	}
}

// A -> B -> A in one batch ends with the file at its old path.
func TestHandleChangesRenameThereAndBack(t *testing.T) {
	core, ch := startedCore(t)

	for i := range 50 {
		id := fmt.Sprintf("a%d", i)
		b := createTestItem(t, core, id, "before", "todo")
		pathA := filepath.Join(core.Root(), b.Path)
		pathB := filepath.Join(core.Root(), id+"--other.md")
		if err := os.Rename(pathA, pathB); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(pathB, pathA); err != nil {
			t.Fatal(err)
		}
		drainEvents(ch)

		core.handleChanges(map[string]fsnotify.Op{
			pathA: fsnotify.Rename | fsnotify.Create,
			pathB: fsnotify.Create | fsnotify.Rename,
		})

		assertNoDeleted(t, drainEvents(ch), id)
		assertItemAt(t, core, id, b.Path)
	}
}

// Moving a file into archive/ keeps the item, at its archive path, whether or
// not the watcher sees the file arrive there (archive/ may not exist when
// watching starts) and whatever the batch map order.
func TestHandleChangesArchiveMoveKeepsItem(t *testing.T) {
	core, ch := startedCore(t)

	for i := range 50 {
		id := fmt.Sprintf("z%d", i)
		b := createTestItem(t, core, id, "before", "todo")
		oldPath := filepath.Join(core.Root(), b.Path)
		archived := filepath.Join(core.Root(), ArchiveDir, filepath.Base(b.Path))
		if err := os.MkdirAll(filepath.Dir(archived), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(oldPath, archived); err != nil {
			t.Fatal(err)
		}
		drainEvents(ch)

		changes := map[string]fsnotify.Op{oldPath: fsnotify.Rename}
		if i%2 == 0 { // archive/ was watched: the arrival shows up in the batch
			changes[archived] = fsnotify.Create
		}
		core.handleChanges(changes)

		assertNoDeleted(t, drainEvents(ch), id)
		assertItemAt(t, core, id, filepath.Join(ArchiveDir, filepath.Base(b.Path)))
	}
}

// A title edit of an archived item re-slugs it inside archive/: it is the same
// batch as any re-slug, so the item stays.
func TestHandleChangesArchivedReslugKeepsItem(t *testing.T) {
	core, ch := startedCore(t)

	for i := range 20 {
		id := fmt.Sprintf("y%d", i)
		createTestItem(t, core, id, "before", "completed")
		if err := core.Archive(id, nil); err != nil {
			t.Fatal(err)
		}
		oldPath := filepath.Join(core.Root(), ArchiveDir, id+"--before.md")
		newPath := filepath.Join(core.Root(), ArchiveDir, id+"--after.md")
		if err := os.Rename(oldPath, newPath); err != nil {
			t.Fatal(err)
		}
		drainEvents(ch)

		core.handleChanges(map[string]fsnotify.Op{oldPath: fsnotify.Rename, newPath: fsnotify.Create})

		assertNoDeleted(t, drainEvents(ch), id)
		assertItemAt(t, core, id, filepath.Join(ArchiveDir, id+"--after.md"))
	}
}

func TestHandleChangesDeletedArchivedItemIsDropped(t *testing.T) {
	core, _ := startedCore(t)

	createTestItem(t, core, "x1", "before", "completed")
	if err := core.Archive("x1", nil); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(core.Root(), ArchiveDir, "x1--before.md")
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}

	core.handleChanges(map[string]fsnotify.Op{path: fsnotify.Remove})

	if _, err := core.Get("x1"); err == nil {
		t.Fatal("deleted archived item is still loaded")
	}
}

// eventually polls ok until it holds, for what the running watcher delivers.
func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); !ok(); time.Sleep(10 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
	}
}

func TestArchiveKeepsItemWhileWatching(t *testing.T) {
	core, ch := startedCore(t)

	createTestItem(t, core, "ar1", "before", "completed")
	time.Sleep(3 * debounceDelay)
	drainEvents(ch)
	if err := core.Archive("ar1", nil); err != nil {
		t.Fatal(err)
	}
	time.Sleep(3 * debounceDelay) // the watcher sees the old path go

	assertNoDeleted(t, drainEvents(ch), "ar1")
	assertItemAt(t, core, "ar1", filepath.Join(ArchiveDir, "ar1--before.md"))
}

// Another process moves the file and archive/ did not exist when watching
// started: the item stays, and later writes inside archive/ are seen.
func TestWatcherKeepsItemMovedIntoNewArchiveDir(t *testing.T) {
	core, ch := startedCore(t)

	b := createTestItem(t, core, "na1", "before", "completed")
	time.Sleep(3 * debounceDelay)
	drainEvents(ch)
	archived := filepath.Join(core.Root(), ArchiveDir, filepath.Base(b.Path))
	if err := os.MkdirAll(filepath.Dir(archived), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(filepath.Join(core.Root(), b.Path), archived); err != nil {
		t.Fatal(err)
	}

	eventually(t, "the archive path", func() bool {
		got, err := core.Get("na1")
		if err != nil {
			t.Fatalf("item lost: %v", err)
		}
		return IsArchivedPath(got.Path)
	})
	assertNoDeleted(t, drainEvents(ch), "na1")

	if err := os.WriteFile(archived, []byte("---\ntitle: edited in archive\nstatus: completed\ntype: task\n---\n"), 0644); err != nil {
		t.Fatal(err)
	}
	eventually(t, "the edit inside archive/", func() bool {
		got, err := core.Get("na1")
		return err == nil && got.Title == "edited in archive"
	})
}

// A file that is already in archive/ when the watch of the new directory starts
// (a checkout, a copy) is loaded too.
func TestWatcherLoadsFilesOfNewArchiveDir(t *testing.T) {
	core, _ := startedCore(t)

	staged := filepath.Join(t.TempDir(), ArchiveDir)
	if err := os.MkdirAll(staged, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(staged, "nb1--old.md"), []byte("---\ntitle: old\nstatus: completed\ntype: task\n---\n"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(staged, filepath.Join(core.Root(), ArchiveDir)); err != nil {
		t.Fatal(err)
	}

	eventually(t, "the archived item", func() bool {
		_, err := core.Get("nb1")
		return err == nil
	})
}

// The worktree watcher has the same batch: a worktree-only item that is
// re-slugged must survive, without a DELETED, whatever the map order.
func TestHandleWorktreeChangesReslugKeepsItem(t *testing.T) {
	core, ch := startedCore(t)

	wtDir := t.TempDir()
	itemsDir := filepath.Join(wtDir, config.DefaultStoreDir)
	if err := os.MkdirAll(itemsDir, 0755); err != nil {
		t.Fatal(err)
	}
	wt := &worktreeWatcher{worktreePath: wtDir, itemsDir: itemsDir}
	content := []byte("---\ntitle: before\nstatus: todo\ntype: task\n---\n")

	for i := range 50 {
		id := fmt.Sprintf("w%d", i)
		oldPath := filepath.Join(itemsDir, id+"--before.md")
		newPath := filepath.Join(itemsDir, id+"--after.md")
		if err := os.WriteFile(oldPath, content, 0644); err != nil {
			t.Fatal(err)
		}
		core.handleWorktreeChanges(wt, map[string]fsnotify.Op{oldPath: fsnotify.Create})
		if _, err := core.Get(id); err != nil {
			t.Fatalf("worktree item %s not loaded: %v", id, err)
		}
		if err := os.Rename(oldPath, newPath); err != nil {
			t.Fatal(err)
		}
		drainEvents(ch)

		core.handleWorktreeChanges(wt, map[string]fsnotify.Op{oldPath: fsnotify.Rename, newPath: fsnotify.Create})

		assertNoDeleted(t, drainEvents(ch), id)
		if _, err := core.Get(id); err != nil {
			t.Fatalf("worktree item %s lost after re-slug: %v", id, err)
		}
	}
}

// A worktree-only item moved into archive/ in the worktree is gone from the
// live store, not kept as a ghost pointing at a vanished file.
func TestHandleWorktreeChangesArchiveMoveDropsItem(t *testing.T) {
	core, _ := startedCore(t)

	wtDir := t.TempDir()
	itemsDir := filepath.Join(wtDir, config.DefaultStoreDir)
	if err := os.MkdirAll(filepath.Join(itemsDir, ArchiveDir), 0755); err != nil {
		t.Fatal(err)
	}
	wt := &worktreeWatcher{worktreePath: wtDir, itemsDir: itemsDir}
	content := []byte("---\ntitle: before\nstatus: todo\ntype: task\n---\n")

	oldPath := filepath.Join(itemsDir, "wa1--before.md")
	if err := os.WriteFile(oldPath, content, 0644); err != nil {
		t.Fatal(err)
	}
	core.handleWorktreeChanges(wt, map[string]fsnotify.Op{oldPath: fsnotify.Create})
	if _, err := core.Get("wa1"); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(oldPath, filepath.Join(itemsDir, ArchiveDir, "wa1--before.md")); err != nil {
		t.Fatal(err)
	}

	core.handleWorktreeChanges(wt, map[string]fsnotify.Op{oldPath: fsnotify.Rename})

	if _, err := core.Get("wa1"); err == nil {
		t.Fatal("item archived in the worktree is still in the live store")
	}
}

// An editor's atomic save or a quick create-and-delete puts Write and Remove of
// one path into one batch: the file is gone, so the item is.
func TestHandleWorktreeChangesWriteThenRemove(t *testing.T) {
	core, ch := startedCore(t)

	wtDir := t.TempDir()
	itemsDir := filepath.Join(wtDir, config.DefaultStoreDir)
	if err := os.MkdirAll(itemsDir, 0755); err != nil {
		t.Fatal(err)
	}
	wt := &worktreeWatcher{worktreePath: wtDir, itemsDir: itemsDir}
	path := filepath.Join(itemsDir, "wr1--before.md")
	if err := os.WriteFile(path, []byte("---\ntitle: before\nstatus: todo\ntype: task\n---\n"), 0644); err != nil {
		t.Fatal(err)
	}
	core.handleWorktreeChanges(wt, map[string]fsnotify.Op{path: fsnotify.Create})
	if _, err := core.Get("wr1"); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	drainEvents(ch)

	core.handleWorktreeChanges(wt, map[string]fsnotify.Op{path: fsnotify.Write | fsnotify.Remove})

	if _, err := core.Get("wr1"); err == nil {
		t.Fatal("item deleted in the worktree is still loaded")
	}
	evs := drainEvents(ch)
	if len(evs) != 1 || evs[0].Type != EventDeleted || evs[0].ItemID != "wr1" {
		t.Fatalf("events = %+v, want one DELETED for wr1", evs)
	}
}

// Moving archive/ itself away sends no event per file: the items below it are
// gone all the same, and they return with the directory.
func TestWatcherMovedArchiveDirDropsItsItems(t *testing.T) {
	core, ch := startedCore(t)

	createTestItem(t, core, "mv1", "before", "completed")
	createTestItem(t, core, "mv2", "before", "todo")
	if err := core.Archive("mv1", nil); err != nil {
		t.Fatal(err)
	}
	time.Sleep(3 * debounceDelay)
	drainEvents(ch)
	archive := filepath.Join(core.Root(), ArchiveDir)
	elsewhere := filepath.Join(t.TempDir(), ArchiveDir)
	if err := os.Rename(archive, elsewhere); err != nil {
		t.Fatal(err)
	}

	var evs []ItemEvent
	eventually(t, "DELETED for the item below archive/", func() bool {
		evs = append(evs, drainEvents(ch)...)
		_, err := core.Get("mv1")
		return err != nil && len(evs) > 0
	})
	if len(evs) != 1 || evs[0].Type != EventDeleted || evs[0].ItemID != "mv1" {
		t.Fatalf("events = %+v, want one DELETED for mv1", evs)
	}
	if _, err := core.Get("mv2"); err != nil {
		t.Fatalf("item outside archive/ lost: %v", err)
	}

	if err := os.Rename(elsewhere, archive); err != nil {
		t.Fatal(err)
	}
	eventually(t, "the item of the returned archive/", func() bool {
		_, err := core.Get("mv1")
		return err == nil
	})
}

// Unarchiving moves the file out of archive/: the gone path in archive/ does
// not drop the item.
func TestHandleChangesUnarchiveKeepsItem(t *testing.T) {
	core, ch := startedCore(t)

	for i := range 50 {
		id := fmt.Sprintf("u%d", i)
		b := createTestItem(t, core, id, "before", "completed")
		name := filepath.Base(b.Path)
		if err := core.Archive(id, nil); err != nil {
			t.Fatal(err)
		}
		archived := filepath.Join(core.Root(), ArchiveDir, name)
		restored := filepath.Join(core.Root(), name)
		if err := core.Unarchive(id, nil); err != nil {
			t.Fatal(err)
		}
		drainEvents(ch)

		core.handleChanges(map[string]fsnotify.Op{archived: fsnotify.Rename, restored: fsnotify.Create})

		assertNoDeleted(t, drainEvents(ch), id)
		assertItemAt(t, core, id, name)
	}
}

// A file deleted below a sub directory drops its item: the watcher compares the
// gone path with the slash path of the store on every OS.
func TestHandleChangesDeleteBelowSubdirectoryDropsItem(t *testing.T) {
	core, ch := startedCore(t)

	for _, dir := range []string{"sub", ArchiveDir} {
		id := "d-" + dir
		path := filepath.Join(core.Root(), dir, id+"--before.md")
		if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
			t.Fatal(err)
		}
		writeItemFile(t, path, "before")
		core.handleChanges(map[string]fsnotify.Op{path: fsnotify.Create})
		assertItemAt(t, core, id, dir+"/"+id+"--before.md")
		drainEvents(ch) // before the delete: the running watcher sees it too
		if err := os.Remove(path); err != nil {
			t.Fatal(err)
		}

		core.handleChanges(map[string]fsnotify.Op{path: fsnotify.Remove})

		if _, err := core.Get(id); err == nil {
			t.Fatalf("item %s still loaded after its file was deleted", id)
		}
		if !slices.ContainsFunc(drainEvents(ch), func(ev ItemEvent) bool {
			return ev.ItemID == id && ev.Type == EventDeleted
		}) {
			t.Fatalf("item %s: no DELETED published", id)
		}
	}
}
