package itemcore

import (
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

func TestRemoveBlockingEdgesRemovesEveryDeclarationAndKeepsTheRest(t *testing.T) {
	core, itemsDir := setupTestCore(t)
	for _, b := range []*item.Item{
		{ID: "pa", Slug: "pa", Title: "Parent", Status: "todo", Type: "epic"},
		// a->c is declared on both ends, a->b only on a, b->c only on c.
		{ID: "a", Slug: "a", Title: "A", Status: "todo", Parent: "pa", Blocking: []string{"b", "c"}},
		{ID: "b", Slug: "b", Title: "B", Status: "todo"},
		{ID: "c", Slug: "c", Title: "C", Status: "todo", BlockedBy: []string{"a", "b", "z"}},
	} {
		if err := core.Create(b); err != nil {
			t.Fatalf("Create(%s): %v", b.ID, err)
		}
	}
	warmIncoming(core, "c")

	if err := core.RemoveBlockingEdges([]BlockingEdge{{Blocker: "a", Waiting: "c"}}); err != nil {
		t.Fatalf("RemoveBlockingEdges(): %v", err)
	}
	assertIncomingConsistent(t, core, "c")

	reloaded := New(itemsDir, core.config)
	reloaded.SetWarnWriter(nil)
	if err := reloaded.Load(); err != nil {
		t.Fatalf("Load(): %v", err)
	}
	a, _ := reloaded.Get("a")
	c, _ := reloaded.Get("c")
	if want := []string{"b"}; !reflect.DeepEqual(a.Blocking, want) {
		t.Errorf("a.Blocking = %v, want %v", a.Blocking, want)
	}
	if a.Parent != "pa" {
		t.Errorf("a.Parent = %q, want pa", a.Parent)
	}
	if want := []string{"b", "z"}; !reflect.DeepEqual(c.BlockedBy, want) {
		t.Errorf("c.BlockedBy = %v, want %v", c.BlockedBy, want)
	}
}

func edgePair(t *testing.T, core *Core) (blocker, waiting *item.Item) {
	t.Helper()
	blocker = createTestItem(t, core, "ea", "Blocker", "todo")
	waiting = createTestItem(t, core, "eb", "Waiting", "todo")
	etag := waiting.ETag()
	waiting.BlockedBy = []string{"ea"}
	if err := core.Update(waiting, &etag); err != nil {
		t.Fatal(err)
	}
	return blocker, waiting
}

func filesWithID(t *testing.T, dir, id string) []string {
	t.Helper()
	var found []string
	_ = filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() && strings.HasPrefix(d.Name(), id+"--") {
			found = append(found, path)
		}
		return nil
	})
	return found
}

// The edit of the other file is a write like any other: a change another
// process made to that file since this core loaded it must survive.
func TestRemoveBlockingEdgesKeepsAnEditFromAnotherProcess(t *testing.T) {
	core, itemsDir := setupTestCore(t)
	edgePair(t, core)

	other := New(itemsDir, core.config)
	other.SetWarnWriter(nil)
	if err := other.Load(); err != nil {
		t.Fatal(err)
	}
	edited, _ := other.Get("eb")
	edited.Body = "written by another process"
	if err := other.Update(edited, nil); err != nil {
		t.Fatal(err)
	}

	if err := core.RemoveBlockingEdges([]BlockingEdge{{Blocker: "ea", Waiting: "eb"}}); err != nil {
		t.Fatal(err)
	}
	got, _ := core.Get("eb")
	if got.Body != "written by another process" || len(got.BlockedBy) != 0 {
		t.Errorf("eb body %q, blocked_by %v: want the other process's body and no edge", got.Body, got.BlockedBy)
	}
	reloaded := New(itemsDir, core.config)
	reloaded.SetWarnWriter(nil)
	if err := reloaded.Load(); err != nil {
		t.Fatal(err)
	}
	if disk, _ := reloaded.Get("eb"); disk.Body != "written by another process" || len(disk.BlockedBy) != 0 {
		t.Errorf("on disk: body %q, blocked_by %v", disk.Body, disk.BlockedBy)
	}
}

func TestRemoveBlockingEdgesUnderRequireIfMatch(t *testing.T) {
	core, _ := setupTestCoreWithRequireIfMatch(t)
	edgePair(t, core)
	if err := core.RemoveBlockingEdges([]BlockingEdge{{Blocker: "ea", Waiting: "eb"}}); err != nil {
		t.Fatalf("RemoveBlockingEdges under require_if_match: %v", err)
	}
	if b, _ := core.Get("eb"); len(b.BlockedBy) != 0 {
		t.Errorf("eb blocked_by = %v", b.BlockedBy)
	}
}

// An item linked to a worktree has its live copy there, and an item with
// unsaved edits keeps them unsaved: the edit must reach neither main-store file.
func TestRemoveBlockingEdgesLeavesWorktreeAndUnsavedItemsOutOfTheMainStore(t *testing.T) {
	t.Run("linked to a worktree", func(t *testing.T) {
		core, itemsDir := setupTestCore(t)
		_, waiting := edgePair(t, core)
		mainFile := filepath.Join(itemsDir, waiting.Path)
		before, _ := os.ReadFile(mainFile)

		wtDir := t.TempDir()
		wt, _ := core.Get("eb")
		wt.Body = "worktree work"
		if err := core.Update(wt, nil, WithWorktreePath(wtDir)); err != nil {
			t.Fatal(err)
		}
		core.mu.Lock()
		core.worktreeLinks["eb"] = wtDir
		core.mu.Unlock()

		if err := core.RemoveBlockingEdges([]BlockingEdge{{Blocker: "ea", Waiting: "eb"}}); err != nil {
			t.Fatal(err)
		}
		if after, _ := os.ReadFile(mainFile); string(after) != string(before) {
			t.Errorf("main-store file of eb changed:\n%s", after)
		}
		if files := filesWithID(t, itemsDir, "eb"); len(files) != 1 {
			t.Errorf("main store holds %v, want one file for eb", files)
		}
		got, _ := core.Get("eb")
		if got.Body != "worktree work" || len(got.BlockedBy) != 0 {
			t.Errorf("eb body %q, blocked_by %v: want the worktree copy without the edge", got.Body, got.BlockedBy)
		}
		if files := filesWithID(t, wtDir, "eb"); len(files) != 1 {
			t.Fatalf("worktree holds %v, want eb's file", files)
		}
	})

	t.Run("unsaved edits", func(t *testing.T) {
		core, itemsDir := setupTestCore(t)
		_, waiting := edgePair(t, core)
		mainFile := filepath.Join(itemsDir, waiting.Path)
		before, _ := os.ReadFile(mainFile)

		draft, _ := core.Get("eb")
		draft.Body = "not saved yet"
		if err := core.Update(draft, nil, WithPersist(false)); err != nil {
			t.Fatal(err)
		}
		if err := core.RemoveBlockingEdges([]BlockingEdge{{Blocker: "ea", Waiting: "eb"}}); err != nil {
			t.Fatal(err)
		}
		if after, _ := os.ReadFile(mainFile); string(after) != string(before) {
			t.Errorf("unsaved edits reached the main-store file:\n%s", after)
		}
		got, _ := core.Get("eb")
		if got.Body != "not saved yet" || len(got.BlockedBy) != 0 || !core.IsDirty("eb") {
			t.Errorf("eb body %q, blocked_by %v, dirty %v", got.Body, got.BlockedBy, core.IsDirty("eb"))
		}
	})
}
