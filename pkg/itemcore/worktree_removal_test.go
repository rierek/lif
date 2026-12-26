package itemcore

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/fsnotify/fsnotify"
)

// worktreeCopy writes the main file of the item file name into the store dir of
// the worktree wt, with extra appended to its body.
func worktreeCopy(t *testing.T, itemsDir, wt, name, extra string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(itemsDir, name))
	if err != nil {
		t.Fatal(err)
	}
	return writeWorktreeFile(t, itemsDir, wt, name, string(data)+extra)
}

func writeWorktreeFile(t *testing.T, itemsDir, wt, name, content string) string {
	t.Helper()
	path := filepath.Join(wt, filepath.Base(itemsDir), name)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

// removalStore is a store with item "aa", which the worktree changes, and the
// worktree-only item "wo".
func removalStore(t *testing.T) (core *Core, itemsDir, wt, mainFile string) {
	t.Helper()
	core, itemsDir = setupTestCore(t)
	name := createTestItem(t, core, "aa", "A", "todo").Path
	wt = filepath.Join(t.TempDir(), "parent", "wt")
	worktreeCopy(t, itemsDir, wt, name, "\nworktree text\n")
	writeWorktreeFile(t, itemsDir, wt, "wo--only.md", "---\ntitle: Only\nstatus: todo\n---\n")
	if err := core.WatchWorktreeItems(wt); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(core.UnwatchAllWorktrees)
	if !core.IsDirty("aa") {
		t.Fatal("aa is not linked to the worktree")
	}
	return core, itemsDir, wt, filepath.Join(itemsDir, name)
}

func assertMainState(t *testing.T, core *Core, id string) {
	t.Helper()
	got, err := core.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(got.Body, "worktree text") || core.IsDirty(id) || core.WorktreeForItem(id) != "" {
		t.Errorf("%s: body %q, dirty %v, worktree %q: want the main file", id, got.Body, core.IsDirty(id), core.WorktreeForItem(id))
	}
}

// editTitle changes aa the way a mutation does and checks what main holds.
func editTitle(t *testing.T, core *Core, mainFile string) {
	t.Helper()
	b, err := core.Get("aa")
	if err != nil {
		t.Fatal(err)
	}
	b.Title = "Edited"
	err = core.Update(b, nil)
	var mismatch *ETagMismatchError
	if errors.As(err, &mismatch) && mismatch.Implicit {
		if b, err = core.Get("aa"); err != nil {
			t.Fatal(err)
		}
		b.Title = "Edited"
		err = core.Update(b, nil)
	}
	if err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(mainFile)
	if !strings.Contains(string(data), "Edited") || strings.Contains(string(data), "worktree text") {
		t.Errorf("main file:\n%s", data)
	}
}

func TestUnwatchWorktreeRestoresMain(t *testing.T) {
	core, _, wt, _ := removalStore(t)
	events, unsubscribe := core.Subscribe()
	defer unsubscribe()

	core.UnwatchWorktreeItems(wt)

	assertMainState(t, core, "aa")
	if _, err := core.Get("wo"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get(wo) = %v, want ErrNotFound", err)
	}
	got := map[string]EventType{}
	select {
	case batch := <-events:
		for _, ev := range batch {
			got[ev.ItemID] = ev.Type
		}
	default:
	}
	if got["aa"] != EventUpdated || got["wo"] != EventDeleted {
		t.Errorf("events = %v", got)
	}
}

func TestWriteAfterWorktreeRemovalKeepsMainText(t *testing.T) {
	core, _, wt, mainFile := removalStore(t)
	stale, _ := core.Get("aa")
	core.UnwatchWorktreeItems(wt)

	var mismatch *ETagMismatchError
	if err := core.Update(stale, nil); !errors.As(err, &mismatch) {
		t.Errorf("Update with the copy read before the removal = %v, want a mismatch", err)
	}
	editTitle(t, core, mainFile)
}

// A batch of file events that waited for the lock must not load an unwatched
// worktree again.
func TestLateWorktreeBatchAfterUnwatch(t *testing.T) {
	core, itemsDir, wt, mainFile := removalStore(t)
	watcher := core.worktreeWatchers[wt]
	core.UnwatchWorktreeItems(wt)

	path := filepath.Join(wt, filepath.Base(itemsDir), filepath.Base(mainFile))
	core.handleWorktreeChanges(watcher, map[string]fsnotify.Op{path: fsnotify.Write})

	assertMainState(t, core, "aa")
}

func TestWorktreeRemovedWithoutServer(t *testing.T) {
	remove := map[string]func(wt string) error{
		"deleted":      os.RemoveAll,
		"moved":        func(wt string) error { return os.Rename(wt, wt+"-moved") },
		"parent moved": func(wt string) error { return os.Rename(filepath.Dir(wt), filepath.Dir(wt)+"-moved") },
	}
	for name, fn := range remove {
		if runtime.GOOS == "windows" && name != "deleted" {
			continue // the watcher keeps the directory open, and Windows moves no such one
		}
		// No events reach memory before the write.
		t.Run(name+", write at once", func(t *testing.T) {
			core, _, wt, mainFile := removalStore(t)
			if err := fn(wt); err != nil {
				t.Fatal(err)
			}
			editTitle(t, core, mainFile)
			assertMainState(t, core, "aa")
			if _, err := os.Stat(wt); !os.IsNotExist(err) {
				t.Errorf("the write brought the worktree back: %v", err)
			}
		})
		if name == "parent moved" {
			continue // no file event says so; only a write notices
		}
		t.Run(name+", watched", func(t *testing.T) {
			core, _, wt, _ := removalStore(t)
			if err := fn(wt); err != nil {
				t.Fatal(err)
			}
			deadline := time.Now().Add(5 * time.Second)
			for core.IsDirty("aa") || core.IsDirty("wo") {
				if time.Now().After(deadline) {
					t.Fatal("the store still holds the removed worktree")
				}
				time.Sleep(10 * time.Millisecond)
			}
			assertMainState(t, core, "aa")
			if _, err := core.Get("wo"); !errors.Is(err, ErrNotFound) {
				t.Errorf("Get(wo) = %v, want ErrNotFound", err)
			}
		})
	}
}

func TestDeleteAfterWorktreeRemovalKeepsOtherMainText(t *testing.T) {
	core, itemsDir := setupTestCore(t)
	blocker, waiting := edgePair(t, core)
	wt := t.TempDir()
	worktreeCopy(t, itemsDir, wt, waiting.Path, "\nworktree text\n")
	if err := core.WatchWorktreeItems(wt); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(core.UnwatchAllWorktrees)
	if err := os.RemoveAll(wt); err != nil {
		t.Fatal(err)
	}

	// Removing the link rewrites the waiting item.
	if err := core.Delete(blocker.ID, nil); err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(filepath.Join(itemsDir, waiting.Path))
	if strings.Contains(string(data), "worktree text") {
		t.Errorf("main file:\n%s", data)
	}
}

// What the store shows after a removal is what a restart shows: the version of
// a second worktree that changed the item, not the untouched copy of a third.
func TestWorktreeRemovalWithSecondWorktreeMatchesRestart(t *testing.T) {
	for _, how := range []string{"unwatched", "files deleted"} {
		t.Run(how, func(t *testing.T) {
			core, itemsDir := setupTestCore(t)
			name := createTestItem(t, core, "aa", "A", "todo").Path
			root := t.TempDir()
			gone, second, untouched := filepath.Join(root, "a"), filepath.Join(root, "b"), filepath.Join(root, "c")
			worktreeCopy(t, itemsDir, second, name, "\nsecond\n")
			worktreeCopy(t, itemsDir, untouched, name, "")
			file := worktreeCopy(t, itemsDir, gone, name, "\nfirst\n")
			for _, wt := range []string{second, untouched, gone} {
				if err := core.WatchWorktreeItems(wt); err != nil {
					t.Fatal(err)
				}
			}
			t.Cleanup(core.UnwatchAllWorktrees)

			if how == "unwatched" {
				core.UnwatchWorktreeItems(gone)
			} else {
				watcher := core.worktreeWatchers[gone]
				if err := os.Remove(file); err != nil {
					t.Fatal(err)
				}
				core.handleWorktreeChanges(watcher, map[string]fsnotify.Op{file: fsnotify.Remove})
			}

			fresh := New(itemsDir, core.config)
			fresh.SetWarnWriter(nil)
			if err := fresh.Load(); err != nil {
				t.Fatal(err)
			}
			for _, wt := range []string{second, untouched} {
				if err := fresh.WatchWorktreeItems(wt); err != nil {
					t.Fatal(err)
				}
			}
			t.Cleanup(fresh.UnwatchAllWorktrees)

			got, _ := core.Get("aa")
			want, _ := fresh.Get("aa")
			if got.Body != want.Body || core.WorktreeForItem("aa") != fresh.WorktreeForItem("aa") ||
				core.IsDirty("aa") != fresh.IsDirty("aa") {
				t.Errorf("running: %q in %q, fresh load: %q in %q",
					got.Body, core.WorktreeForItem("aa"), want.Body, fresh.WorktreeForItem("aa"))
			}
			if !strings.Contains(got.Body, "second") || core.WorktreeForItem("aa") != second {
				t.Errorf("body %q in %q, want the second worktree's", got.Body, core.WorktreeForItem("aa"))
			}
		})
	}
}

// Once main holds what the worktree changed, after a merge, an edit goes to main
// and stays there when the worktree is removed.
func TestEditAfterMergeReachesMain(t *testing.T) {
	core, itemsDir, wt, mainFile := removalStore(t)
	merged := contentOf(t, filepath.Join(wt, filepath.Base(itemsDir), filepath.Base(mainFile)))
	if err := os.WriteFile(mainFile, []byte(merged), 0o644); err != nil {
		t.Fatal(err)
	}
	core.mu.Lock()
	core.loadChangedLocked(mainFile) // the main watcher
	core.mu.Unlock()

	b, err := core.Get("aa")
	if err != nil {
		t.Fatal(err)
	}
	b.Status = "completed"
	if err := core.Update(b, nil); err != nil {
		t.Fatal(err)
	}

	if got := contentOf(t, mainFile); !strings.Contains(got, "status: completed") {
		t.Errorf("main file:\n%s", got)
	}
	core.UnwatchWorktreeItems(wt)
	if b, err := core.Get("aa"); err != nil || b.Status != "completed" {
		t.Errorf("after the removal: %+v, %v", b, err)
	}
}

// The worktree gave its file another name: a delete takes main's file.
func TestDeleteOfItemRenamedInWorktree(t *testing.T) {
	core, itemsDir := setupTestCore(t)
	main := createTestItem(t, core, "aa", "A", "todo").Path
	wt := t.TempDir()
	writeWorktreeFile(t, itemsDir, wt, "aa--renamed.md", contentOf(t, filepath.Join(itemsDir, main))+"\nworktree text\n")
	if err := core.WatchWorktreeItems(wt); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(core.UnwatchAllWorktrees)

	if err := core.Delete("aa", nil); err != nil {
		t.Fatal(err)
	}

	if _, err := os.Stat(filepath.Join(itemsDir, main)); !os.IsNotExist(err) {
		t.Errorf("main file: %v, want none", err)
	}
	if got := contentOf(t, filepath.Join(itemsDir, TrashDir, "aa", main)); strings.Contains(got, "worktree text") {
		t.Errorf("file in the trash:\n%s", got)
	}
}

// The check before a write notices a removed worktree as the write does: the
// refusal leaves main's state in memory, so the next try goes through.
func TestCheckIfMatchDropsARemovedWorktree(t *testing.T) {
	core, _, wt, _ := removalStore(t)
	held, err := core.Get("aa")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.RemoveAll(wt); err != nil {
		t.Fatal(err)
	}

	var mismatch *ETagMismatchError
	if err := core.CheckIfMatch(held, held.ETag()); !errors.As(err, &mismatch) {
		t.Errorf("CheckIfMatch() with the worktree's etag = %v, want a conflict", err)
	}
	assertMainState(t, core, "aa")
	now, err := core.Get("aa")
	if err != nil {
		t.Fatal(err)
	}
	if err := core.CheckIfMatch(now, now.ETag()); err != nil {
		t.Errorf("CheckIfMatch() of main's state = %v", err)
	}
}
