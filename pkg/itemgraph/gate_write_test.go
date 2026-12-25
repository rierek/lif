package itemgraph

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/itemcore"
)

// A gate task that writes its own item runs once and ends the write in a
// conflict: under a file watcher that loads that write while the gate still
// runs, before it has, and for an item linked to a worktree.
func TestGateThatWritesItsItemRunsOnceUnderAWatcher(t *testing.T) {
	for _, linked := range []bool{false, true} {
		for _, slow := range []bool{true, false} {
			t.Run("linked "+strconv.FormatBool(linked)+", outlasts the debounce "+strconv.FormatBool(slow), func(t *testing.T) {
				r := newTestResolver(t)
				const id = "beans-gw01"
				createTyped(t, r, id, "task", "")
				if err := r.Core.StartWatching(); err != nil {
					t.Fatal(err)
				}
				t.Cleanup(func() { _ = r.Core.Unwatch() })
				dir := r.Core.Root()
				if linked {
					dir = linkToWorktree(t, r, id)
				}
				rec := newRecorder(r)
				rec.beforeFn = func(Mutation) (bool, error) {
					// The gate task: another process that writes the item.
					other := itemcore.New(dir, r.Core.Config())
					if err := other.Load(); err != nil {
						t.Fatal(err)
					}
					g, err := other.Get(id)
					if err != nil {
						t.Fatal(err)
					}
					g.Body += "gate run\n"
					if err := other.Update(g, nil); err != nil {
						t.Fatalf("gate write: %v", err)
					}
					if slow {
						waitForBody(t, r, id, g.Body)
					}
					return true, nil
				}

				_, err := r.UpdateItem(context.Background(), id, statusInput("in-progress"))

				var mismatch *itemcore.ETagMismatchError
				if !errors.As(err, &mismatch) {
					t.Errorf("error = %v, want ETagMismatchError", err)
				}
				if len(rec.log) != 1 {
					t.Errorf("the gate ran %d times, want once", len(rec.log))
				}
				other := itemcore.New(dir, r.Core.Config())
				if err := other.Load(); err != nil {
					t.Fatal(err)
				}
				disk, err := other.Get(id)
				if err != nil {
					t.Fatal(err)
				}
				if n := strings.Count(disk.Body, "gate run"); n != 1 || disk.Status != "todo" {
					t.Errorf("on disk: %d gate lines, status %q; want the one write of the gate and no other", n, disk.Status)
				}
			})
		}
	}
}

// linkToWorktree gives the item a changed copy in a worktree, which links it
// there, and returns the worktree\x27s store directory.
func linkToWorktree(t *testing.T, r *CoreResolver, id string) string {
	t.Helper()
	wt := t.TempDir()
	dir := filepath.Join(wt, filepath.Base(r.Core.Root()))
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	b, err := r.Core.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	main, err := os.ReadFile(filepath.Join(r.Core.Root(), b.Path))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, b.Path), append(main, "in the worktree\n"...), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := r.Core.WatchWorktreeItems(wt); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { r.Core.UnwatchWorktreeItems(wt) })
	if r.Core.WorktreeForItem(id) != wt {
		t.Fatal("the item is not linked to the worktree")
	}
	return dir
}

// waitForBody waits until the watcher has loaded the write of another process.
func waitForBody(t *testing.T, r *CoreResolver, id, body string) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); ; time.Sleep(10 * time.Millisecond) {
		b, err := r.Core.Get(id)
		if err == nil && strings.TrimSpace(b.Body) == strings.TrimSpace(body) {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("the watcher did not load the write: %v", err)
		}
	}
}

// A write that other writes keep beating gives up after staleRetries, so its
// gate runs a bounded number of times, and says why.
func TestWriteGivesUpAfterStaleRetries(t *testing.T) {
	r := newTestResolver(t)
	const id = "beans-gu01"
	createTyped(t, r, id, "task", "")
	runs := 0
	r.BeforeMutation = func(Mutation) (bool, error) {
		// Another request of this process writes the item every time.
		runs++
		b, err := r.Core.Get(id)
		if err != nil {
			t.Fatal(err)
		}
		b.Body += "another write\n"
		if err := r.Core.Update(b, nil); err != nil {
			t.Fatal(err)
		}
		return true, nil
	}

	_, err := r.UpdateItem(context.Background(), id, statusInput("in-progress"))

	var mismatch *itemcore.ETagMismatchError
	if !errors.As(err, &mismatch) || !strings.HasPrefix(err.Error(), id+" kept changing while it was written, gave up after 21 attempts: ") {
		t.Errorf("error = %v", err)
	}
	if runs != 21 {
		t.Errorf("the gate ran %d times, want 21", runs)
	}
}
