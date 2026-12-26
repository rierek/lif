package itemcore

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/rierek/lif/internal/filelock"
)

const conflicted = "---\ntitle: <<<<<<< HEAD\n=======\n  : [\n---\n"

// unrelatedLinked stores items l0..l5 that wait for target, and "un", which a
// worktree changes. It returns the files of "un".
func unrelatedLinked(t *testing.T, target string) (core *Core, mainFile, wtFile string) {
	t.Helper()
	core, itemsDir := setupTestCore(t)
	createTestItem(t, core, "ta", "Target", "todo")
	for _, id := range []string{"l0", "l1", "l2", "l3", "l4", "l5"} {
		b := createTestItem(t, core, id, id, "todo")
		b.BlockedBy = []string{target}
		if err := core.Update(b, nil); err != nil {
			t.Fatal(err)
		}
	}
	name := createTestItem(t, core, "un", "Unrelated", "todo").Path
	wt := t.TempDir()
	wtFile = worktreeCopy(t, itemsDir, wt, name, "\nworktree text\n")
	if err := core.WatchWorktreeItems(wt); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(core.UnwatchAllWorktrees)
	return core, filepath.Join(itemsDir, name), wtFile
}

func TestBadLinkedItemDoesNotStopLinkChanges(t *testing.T) {
	spoil := map[string]func(t *testing.T, main, wt string){
		"worktree file unreadable": func(t *testing.T, _, wt string) { writeFile(t, wt, conflicted) },
		"main file unreadable":     func(t *testing.T, main, _ string) { writeFile(t, main, conflicted) },
		"worktree file read-only": func(t *testing.T, _, wt string) {
			if err := os.Chmod(wt, 0o444); err != nil {
				t.Fatal(err)
			}
		},
	}
	change := map[string]struct {
		target string
		run    func(*Core) error
	}{
		"delete": {"ta", func(c *Core) error { return c.Delete("ta", nil) }},
		"fix":    {"nope", func(c *Core) error { _, err := c.FixBrokenLinks(); return err }},
	}
	for spoilName, spoilFn := range spoil {
		for changeName, tc := range change {
			t.Run(changeName+", "+spoilName, func(t *testing.T) {
				core, main, wt := unrelatedLinked(t, tc.target)
				spoilFn(t, main, wt)
				if err := tc.run(core); err != nil {
					t.Fatal(err)
				}
				for _, id := range []string{"l0", "l1", "l2", "l3", "l4", "l5"} {
					b, _ := core.Get(id)
					if got := contentOf(t, filepath.Join(core.Root(), b.Path)); strings.Contains(got, "- "+tc.target+"\n") {
						t.Errorf("%s still names %s", id, tc.target)
					}
				}
			})
		}
	}
}

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

// With both watchers running, the change of a main file leaves the worktree
// version of a linked item in memory.
func TestDeleteKeepsWorktreeVersionWhileWatching(t *testing.T) {
	for name, inWorktree := range map[string]bool{"link in both files": true, "link in main only": false} {
		t.Run(name, func(t *testing.T) {
			core, itemsDir := setupTestCore(t)
			waiting := createTestItem(t, core, "eb", "Waiting", "todo")
			wt := t.TempDir()
			wtFile := worktreeCopy(t, itemsDir, wt, waiting.Path, "\nworktree text\n")
			if err := core.StartWatching(); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = core.Unwatch() })
			if err := core.WatchWorktreeItems(wt); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(core.UnwatchAllWorktrees)

			for i := range 15 {
				blocker := createTestItem(t, core, fmt.Sprintf("b%d", i), "Blocker", "todo")
				link := "blocked_by:\n    - " + blocker.ID + "\n"
				for _, path := range []string{filepath.Join(itemsDir, waiting.Path), wtFile} {
					if path == wtFile && !inWorktree {
						continue
					}
					writeFile(t, path, strings.Replace(contentOf(t, path), "---\n\n", link+"---\n\n", 1))
				}

				if err := core.Delete(blocker.ID, nil); err != nil {
					t.Fatal(err)
				}
				time.Sleep(2 * debounceDelay)

				got, err := core.Get(waiting.ID)
				if err != nil {
					t.Fatal(err)
				}
				if !strings.Contains(got.Body, "worktree text") || !core.IsDirty(waiting.ID) || len(got.BlockedBy) != 0 {
					t.Fatalf("run %d: body %q, blocked_by %v, dirty %v", i, got.Body, got.BlockedBy, core.IsDirty(waiting.ID))
				}
				etag := got.ETag()
				got.Title = fmt.Sprintf("Edit %d", i)
				if err := core.Update(got, &etag); err != nil {
					t.Fatalf("run %d: edit with the shown etag: %v", i, err)
				}
			}
		})
	}
}

func TestUnreadableMainFileKeepsItemAfterUnwatch(t *testing.T) {
	core, _, wt, mainFile := removalStore(t)
	writeFile(t, mainFile, conflicted)

	core.UnwatchWorktreeItems(wt)

	b, err := core.Get("aa")
	if err != nil {
		t.Fatalf("Get(aa) = %v, want the item to stay", err)
	}
	b.Title = "Edited"
	if err := core.Update(b, nil); err == nil {
		t.Error("an edit over the unreadable file succeeded")
	}
	if got := contentOf(t, mainFile); got != conflicted {
		t.Errorf("main file changed:\n%s", got)
	}
}

// An item that only a worktree holds has no main file to look for.
func TestNoStoreWalkForWorktreeOnlyItem(t *testing.T) {
	core, _, _, _ := removalStore(t)
	for i := range 50 {
		createTestItem(t, core, fmt.Sprintf("m%d", i), "Main", "todo")
	}
	allocs := testing.AllocsPerRun(10, func() {
		core.mu.Lock()
		defer core.mu.Unlock()
		if b, err := core.mainItemLocked("wo"); b != nil || err != nil {
			t.Fatal(b, err)
		}
	})
	if allocs > 20 {
		t.Errorf("%v allocations: the store was walked", allocs)
	}
}

// A link change that waited for a writer who replaced the file locks the new
// file before it writes.
func TestLinkRemovalLocksReplacedFile(t *testing.T) {
	skipWhereOpenFilesCannotMove(t)
	core, itemsDir := setupTestCore(t)
	blocker, waiting := edgePair(t, core)
	path := filepath.Join(itemsDir, waiting.Path)
	content := contentOf(t, path)
	first, err := filelock.Acquire(path, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() {
		_, err := core.RemoveLinksTo(blocker.ID)
		done <- err
	}()
	time.Sleep(100 * time.Millisecond) // waits for the first lock

	writeFile(t, path+".new", content)
	if err := os.Rename(path+".new", path); err != nil {
		t.Fatal(err)
	}
	second, err := filelock.Acquire(path, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	_ = first.Release()
	time.Sleep(100 * time.Millisecond)
	if contentOf(t, path) != content {
		t.Error("written while another writer held the file")
	}
	_ = second.Release()

	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if strings.Contains(contentOf(t, path), "blocked_by") {
		t.Errorf("link not removed:\n%s", contentOf(t, path))
	}
}
