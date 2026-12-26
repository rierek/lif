package itemcore

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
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
	core.mu.Lock()
	core.overlayWorktreeLocked(&worktreeWatcher{worktreePath: wt, itemsDir: dir}, nil)
	core.mu.Unlock()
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
	"the store was loaded again after a change of the main file": func(t *testing.T, c *Core, mainFile, _ string) {
		writeAfter(t, mainFile, mainFile, "changed in main\n")
		if err := c.Load(); err != nil {
			t.Fatal(err)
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
			before, mainBefore := contentOf(t, worktreeFile), contentOf(t, mainFile)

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
			if got := contentOf(t, mainFile); got != mainBefore {
				t.Errorf("main file = %q, want it unchanged", got)
			}
		})
	}
}

// A delete with an If-Match compares it with the worktree file only, and takes
// the item away: from the main store, or from the worktree that alone holds it.
func TestDeleteOfALinkedItem(t *testing.T) {
	for name, state := range map[string]struct {
		arrange      func(t *testing.T, c *Core, mainFile, worktreeFile string)
		worktreeOnly bool
	}{
		"linked":                          {arrange: func(*testing.T, *Core, string, string) {}},
		"after a change of the main file": {arrange: behind["the store was loaded again after a change of the main file"]},
		"only in the worktree":            {worktreeOnly: true},
	} {
		t.Run(name, func(t *testing.T) {
			core, id, mainFile, worktreeFile := linkedItem(t)
			if state.worktreeOnly {
				id, mainFile, worktreeFile = worktreeOnly(t, core, filepath.Dir(worktreeFile))
			} else {
				state.arrange(t, core, mainFile, worktreeFile)
			}
			stale := "0123456789abcdef"
			var mismatch *ETagMismatchError
			if err := core.Delete(id, &stale); !errors.As(err, &mismatch) {
				t.Errorf("Delete() with a stale etag = %v, want a conflict", err)
			}
			etag := item.ETagOf([]byte(contentOf(t, worktreeFile)))

			err := core.Delete(id, &etag)
			// After a main change the first delete may be refused: the client reads again.
			if b, getErr := core.Get(id); errors.As(err, &mismatch) && getErr == nil {
				again := b.ETag()
				err = core.Delete(id, &again)
			}

			if err != nil {
				t.Fatalf("Delete() = %v", err)
			}
			if _, err := core.Get(id); !errors.Is(err, ErrNotFound) {
				t.Errorf("Get() after the delete = %v", err)
			}
			if _, err := os.Stat(mainFile); !os.IsNotExist(err) {
				t.Errorf("main file: %v, want none", err)
			}
			if core.WorktreeForItem(id) != "" {
				t.Error("the deleted item is still linked")
			}
			if state.worktreeOnly {
				if _, _, err := core.Restore(id); err != nil {
					t.Errorf("Restore() = %v", err)
				}
			}
		})
	}
}

// worktreeOnly adds an item that only the worktree of dir holds.
func worktreeOnly(t *testing.T, c *Core, dir string) (id, mainFile, worktreeFile string) {
	t.Helper()
	id, name := "test-wo01", "test-wo01--only-there.md"
	worktreeFile = filepath.Join(dir, name)
	if err := os.WriteFile(worktreeFile, []byte("---\ntitle: Only there\nstatus: todo\n---\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	c.mu.Lock()
	c.overlayWorktreeLocked(&worktreeWatcher{worktreePath: filepath.Dir(dir), itemsDir: dir}, nil)
	c.mu.Unlock()
	return id, filepath.Join(c.Root(), name), worktreeFile
}

// A write never brings back a worktree file that is gone: it is refused as for
// a file of the main store.
func TestWriteNeverRecreatesAWorktreeFile(t *testing.T) {
	gone := map[string]func(dir, file string) error{
		"deleted": func(_, file string) error { return os.Remove(file) },
		"moved to archive": func(dir, file string) error {
			archive := filepath.Join(dir, ArchiveDir)
			if err := os.Mkdir(archive, 0o755); err != nil {
				return err
			}
			return os.Rename(file, filepath.Join(archive, filepath.Base(file)))
		},
		"worktree removed": func(dir, _ string) error { return os.RemoveAll(filepath.Dir(dir)) },
	}
	for name, remove := range gone {
		for _, withIfMatch := range []bool{false, true} {
			t.Run(name+", ifMatch "+strconv.FormatBool(withIfMatch), func(t *testing.T) {
				core, id, _, worktreeFile := linkedItem(t)
				b, err := core.Get(id)
				if err != nil {
					t.Fatal(err)
				}
				var ifMatch *string
				if withIfMatch {
					etag := b.ETag()
					ifMatch = &etag
				}
				if err := remove(filepath.Dir(worktreeFile), worktreeFile); err != nil {
					t.Fatal(err)
				}

				b.Status = "in-progress"
				err = core.Update(b, ifMatch)

				// Not implicit: a retry would find no file either.
				var mismatch *ETagMismatchError
				if !errors.As(err, &mismatch) || mismatch.Implicit {
					t.Errorf("Update() = %v, want a conflict that is not retried", err)
				}
				if _, err := os.Stat(worktreeFile); !os.IsNotExist(err) {
					t.Errorf("worktree file: %v, want none", err)
				}
			})
		}
	}
}

// A copy in a subfolder of the worktree's store is written where it is.
func TestWriteOfALinkedItemKeepsItsSubfolder(t *testing.T) {
	core, id, _, worktreeFile := linkedItem(t)
	dir := filepath.Dir(worktreeFile)
	nested := filepath.Join(dir, "sub", filepath.Base(worktreeFile))
	if err := os.Mkdir(filepath.Dir(nested), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(worktreeFile, nested); err != nil {
		t.Fatal(err)
	}

	for range 2 {
		b, err := core.Get(id)
		if err != nil {
			t.Fatal(err)
		}
		b.Status = "in-progress"
		if err := core.Update(b, nil); err != nil {
			t.Fatal(err)
		}
	}

	if _, err := os.Stat(worktreeFile); !os.IsNotExist(err) {
		t.Errorf("a copy at the top level: %v", err)
	}
	if got := contentOf(t, nested); !strings.Contains(got, "status: in-progress") {
		t.Errorf("nested file = %q, want the change", got)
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
	behind["the store was loaded again after a change of the main file"](t, core, mainFile, renamed)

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
