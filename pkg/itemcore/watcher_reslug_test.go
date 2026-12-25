package itemcore

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"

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

// Moving a file into archive/ drops the item from the live store, whether or
// not the watcher sees the file arrive there (archive/ may not exist when
// watching starts) and whatever the batch map order.
func TestHandleChangesArchiveMoveDropsItem(t *testing.T) {
	core, ch := startedCore(t)

	for i := range 50 {
		id := fmt.Sprintf("z%d", i)
		b := createTestItem(t, core, id, "before", "todo")
		oldPath := filepath.Join(core.Root(), b.Path)
		archived := filepath.Join(core.Root(), ArchiveDir, filepath.Base(b.Path))
		if i%4 < 2 { // Core.Archive points the item into archive/ first
			if err := core.Archive(id); err != nil {
				t.Fatal(err)
			}
		} else { // another process moves the file
			if err := os.MkdirAll(filepath.Dir(archived), 0755); err != nil {
				t.Fatal(err)
			}
			if err := os.Rename(oldPath, archived); err != nil {
				t.Fatal(err)
			}
		}
		drainEvents(ch)

		changes := map[string]fsnotify.Op{oldPath: fsnotify.Rename}
		if i%2 == 0 { // archive/ was watched: the arrival shows up in the batch
			changes[archived] = fsnotify.Create
		}
		core.handleChanges(changes)

		if _, err := core.Get(id); err == nil {
			t.Fatalf("item %s still in the live store after moving to archive/", id)
		}
	}
}

// A title edit of an archived item renames the file inside archive/: the item
// stays loaded. archive/ exists when watching starts, so it is watched.
func TestHandleChangesArchivedReslugKeepsItem(t *testing.T) {
	core, _ := setupTestCore(t)
	archive := filepath.Join(core.Root(), ArchiveDir)
	if err := os.MkdirAll(archive, 0755); err != nil {
		t.Fatal(err)
	}
	if err := core.StartWatching(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { core.Unwatch() })
	ch, unsub := core.Subscribe()
	t.Cleanup(unsub)

	for i := range 50 {
		id := fmt.Sprintf("s%d", i)
		b := createTestItem(t, core, id, "before", "todo")
		if err := core.Archive(id); err != nil {
			t.Fatal(err)
		}
		oldPath := filepath.Join(archive, filepath.Base(b.Path))
		newPath := filepath.Join(archive, id+"--after.md")
		if err := os.Rename(oldPath, newPath); err != nil {
			t.Fatal(err)
		}
		drainEvents(ch)

		core.handleChanges(map[string]fsnotify.Op{oldPath: fsnotify.Rename, newPath: fsnotify.Create})

		assertNoDeleted(t, drainEvents(ch), id)
		assertItemAt(t, core, id, ArchiveDir+"/"+id+"--after.md")
	}
}

// Unarchiving moves the file out of archive/: the gone path in archive/ does
// not drop the item.
func TestHandleChangesUnarchiveKeepsItem(t *testing.T) {
	core, ch := startedCore(t)

	for i := range 50 {
		id := fmt.Sprintf("u%d", i)
		b := createTestItem(t, core, id, "before", "todo")
		name := filepath.Base(b.Path)
		if err := core.Archive(id); err != nil {
			t.Fatal(err)
		}
		archived := filepath.Join(core.Root(), ArchiveDir, name)
		restored := filepath.Join(core.Root(), name)
		if err := core.Unarchive(id); err != nil {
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
