package itemcore

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
)

// linkedItem stores an item that waits for another one and links it to a
// worktree with a text of its own, as the worktree watcher does, but without a
// watcher: a test says when this Core learns of a change.
func linkedItem(t *testing.T) (core *Core, id, mainFile, worktreeFile string) {
	t.Helper()
	core, _ = setupTestCore(t)
	createTestItem(t, core, "test-ot01", "Other", "todo")
	b := createTestItem(t, core, "test-ln01", "Linked", "todo")
	b.BlockedBy = []string{"test-ot01"}
	if err := core.Update(b, nil); err != nil {
		t.Fatal(err)
	}
	wt := t.TempDir()
	dir := filepath.Join(wt, config.DefaultStoreDir)
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	mainFile = filepath.Join(core.Root(), b.Path)
	worktreeFile = filepath.Join(dir, b.Path)
	writeAfter(t, mainFile, worktreeFile, "text of the worktree\n")
	core.loadWorktreeItemsInitial(&worktreeWatcher{worktreePath: wt, itemsDir: dir})
	if core.WorktreeForItem(b.ID) != wt {
		t.Fatal("the item is not linked")
	}
	return core, b.ID, mainFile, worktreeFile
}

// writeAfter writes the content of from with text appended to to, as another
// process does.
func writeAfter(t *testing.T, from, to, text string) {
	t.Helper()
	content, err := os.ReadFile(from)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(to, append(content, text...), 0o644); err != nil {
		t.Fatal(err)
	}
}

func contentOf(t *testing.T, path string) string {
	t.Helper()
	content, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(content)
}

// behind are the two ways what this Core holds of a linked item falls behind
// the worktree file, which backs it.
var behind = map[string]func(t *testing.T, c *Core, mainFile, worktreeFile string){
	"another process wrote the worktree file": func(t *testing.T, _ *Core, _, worktreeFile string) {
		writeAfter(t, worktreeFile, worktreeFile, "added by another process\n")
	},
	"the watcher took the changed main file": func(t *testing.T, c *Core, mainFile, _ string) {
		writeAfter(t, mainFile, mainFile, "changed in main\n")
		c.mu.Lock()
		defer c.mu.Unlock()
		if _, ok := c.loadChangedLocked(mainFile); !ok {
			t.Fatal("the main file did not load")
		}
	},
}

// An If-Match is compared with the file that backs the item: the write of an
// etag that is not the worktree file's changes nothing, and a fresh read gives
// the worktree's state, which can then be written.
func TestIfMatchOfALinkedItemIsComparedWithTheWorktreeFile(t *testing.T) {
	for name, fallBehind := range behind {
		t.Run(name, func(t *testing.T) {
			core, id, mainFile, worktreeFile := linkedItem(t)
			fallBehind(t, core, mainFile, worktreeFile)
			before := contentOf(t, worktreeFile)
			b, err := core.Get(id)
			if err != nil {
				t.Fatal(err)
			}

			etag := b.ETag()
			b.Status = "in-progress"
			err = core.Update(b, &etag)

			var mismatch *ETagMismatchError
			if !errors.As(err, &mismatch) || mismatch.Implicit {
				t.Errorf("Update() = %v, want a conflict of the given etag", err)
			}
			if got := contentOf(t, worktreeFile); got != before {
				t.Errorf("worktree file = %q, want it unchanged", got)
			}

			fresh, err := core.Get(id)
			if err != nil {
				t.Fatal(err)
			}
			etag = fresh.ETag()
			fresh.Status = "in-progress"
			if err := core.Update(fresh, &etag); err != nil {
				t.Fatalf("Update() after a fresh read = %v", err)
			}
			if got := contentOf(t, worktreeFile); !strings.Contains(got, "text of the worktree") || !strings.Contains(got, "status: in-progress") {
				t.Errorf("worktree file = %q, want its text and the change", got)
			}
		})
	}
}

// The removal of a link from a linked item keeps what the worktree file holds.
func TestRemovingALinkOfALinkedItemKeepsTheWorktreeText(t *testing.T) {
	for name, fallBehind := range behind {
		t.Run(name, func(t *testing.T) {
			core, id, mainFile, worktreeFile := linkedItem(t)
			fallBehind(t, core, mainFile, worktreeFile)
			before := contentOf(t, worktreeFile)

			if err := core.RemoveBlockingEdges([]BlockingEdge{{Blocker: "test-ot01", Waiting: id}}); err != nil {
				t.Fatal(err)
			}

			got := contentOf(t, worktreeFile)
			for _, line := range strings.Split(before, "\n") {
				if strings.Contains(line, "text of") || strings.Contains(line, "added by") {
					if !strings.Contains(got, line) {
						t.Errorf("worktree file = %q, lost %q", got, line)
					}
				}
			}
			if b, err := core.Get(id); err != nil || slices.Contains(b.BlockedBy, "test-ot01") || strings.Contains(got, "test-ot01") {
				t.Errorf("the link is still there: %v, %q", err, got)
			}
		})
	}
}

// A delete with an If-Match that is not the worktree file's moves nothing.
func TestDeleteOfALinkedItemComparesTheWorktreeFile(t *testing.T) {
	core, id, mainFile, worktreeFile := linkedItem(t)
	behind["the watcher took the changed main file"](t, core, mainFile, worktreeFile)
	b, err := core.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	etag := b.ETag()

	err = core.Delete(id, &etag)

	var mismatch *ETagMismatchError
	if !errors.As(err, &mismatch) {
		t.Errorf("Delete() = %v, want a conflict", err)
	}
	if _, err := os.Stat(mainFile); err != nil {
		t.Errorf("main file: %v, want it in place", err)
	}
}

// A title change in the worktree renames its file. What a change of the main
// file put into memory has the old name: the write still goes to the renamed
// file, after a conflict, and makes no second one.
func TestWriteOfALinkedItemFollowsTheRenamedWorktreeFile(t *testing.T) {
	core, id, mainFile, worktreeFile := linkedItem(t)
	dir := filepath.Dir(worktreeFile)
	renamed := filepath.Join(dir, id+"--renamed-there.md")
	if err := os.Rename(worktreeFile, renamed); err != nil {
		t.Fatal(err)
	}
	behind["the watcher took the changed main file"](t, core, mainFile, renamed)

	for attempt := range 2 {
		b, err := core.Get(id)
		if err != nil {
			t.Fatal(err)
		}
		etag := b.ETag()
		b.Status = "in-progress"
		var mismatch *ETagMismatchError
		if err := core.Update(b, &etag); attempt == 0 && !errors.As(err, &mismatch) || attempt == 1 && err != nil {
			t.Fatalf("write %d: %v", attempt+1, err)
		}
	}

	files, err := filepath.Glob(filepath.Join(dir, "*.md"))
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(files, []string{renamed}) {
		t.Errorf("worktree files = %v, want only the renamed one", files)
	}
	if got := contentOf(t, renamed); !strings.Contains(got, "text of the worktree") || !strings.Contains(got, "status: in-progress") {
		t.Errorf("worktree file = %q, want its text and the change", got)
	}
}
