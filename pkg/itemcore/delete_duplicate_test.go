package itemcore

import (
	"errors"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/fsnotify/fsnotify"
)

// duplicateStore holds x-1 twice, the later path in items, and x-2 linking to it.
func duplicateStore(t *testing.T) (*Core, string, <-chan []ItemEvent) {
	t.Helper()
	c, root := setupTestCore(t)
	putFile(t, root, "x-1--a.md", "title: A\nstatus: todo\n", "")
	putFile(t, root, "x-1--b.md", "title: B\nstatus: todo\n", "")
	putFile(t, root, "x-2--c.md", "title: C\nstatus: todo\nblocked_by: [x-1]\n", "")
	putFile(t, root, "attachments/x-1/note.txt", "", "")
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	ch, stop := c.Subscribe()
	t.Cleanup(stop)
	return c, root, ch
}

func TestDeleteOfADuplicateIDShowsTheOtherFile(t *testing.T) {
	c, root, ch := duplicateStore(t)
	c.watching, c.done = true, make(chan struct{}) // handleChanges is called by hand
	shown := mustGet(t, c, "x-1")
	if shown.Title != "B" {
		t.Fatalf("x-1 shows %q, want the last file", shown.Title)
	}
	var warned strings.Builder
	c.SetWarnWriter(&warned)
	etag := shown.ETag()
	if err := c.Delete("x-1", &etag); err != nil {
		t.Fatal(err)
	}
	c.handleChanges(map[string]fsnotify.Op{filepath.Join(root, "x-1--b.md"): fsnotify.Rename})

	wantFiles(t, root, "x-1--a.md", "x-2--c.md")
	if got := mustGet(t, c, "x-1"); got.Title != "A" {
		t.Errorf("x-1 shows %q, want the file that is left", got.Title)
	}
	if got := eventsOf(ch, "x-1"); !slices.Equal(got, []EventType{EventUpdated}) {
		t.Errorf("events = %v, want one update", got)
	}
	if dups := c.DuplicateIDs(); len(dups) != 0 {
		t.Errorf("DuplicateIDs = %v, want none", dups)
	}
	if !strings.Contains(warned.String(), "x-1--b.md is in the trash, x-1--a.md is the item now") {
		t.Errorf("warning = %q, want both files named", warned.String())
	}
	// The ID lives on, and with it what belongs to it.
	if got := mustGet(t, freshCore(t, root), "x-2").BlockedBy; !slices.Equal(got, []string{"x-1"}) {
		t.Errorf("blocked_by of x-2 = %v, want the link kept", got)
	}
	if names, err := c.AttachmentNames("x-1"); err != nil || len(names) != 1 {
		t.Errorf("attachments = %v, %v, want them kept", names, err)
	}

	// The restore is refused while the ID is taken, and works once it is free.
	_, _, err := c.Restore("x-1")
	if !errors.Is(err, ErrRestoreConflict) || !strings.Contains(err.Error(), "x-1--a.md") {
		t.Errorf("Restore = %v, want a conflict that names the file", err)
	}
	plan, err := c.PlanRenameID("x-1", "x-9")
	if err != nil {
		t.Fatal(err)
	}
	if err := c.ApplyRename(plan); err != nil {
		t.Fatal(err)
	}
	b, lost, err := c.Restore("x-1")
	if err != nil || b.Title != "B" || len(lost) != 0 {
		t.Fatalf("Restore = %+v, %v, %v, want B back", b, lost, err)
	}
	if got := mustGet(t, c, "x-2").BlockedBy; !slices.Equal(got, []string{"x-9"}) {
		t.Errorf("blocked_by of x-2 = %v, want only the renamed item", got)
	}
}

// The store need not know of the other file yet.
func TestDeleteShowsAFileTheWatcherHasNotReported(t *testing.T) {
	c, root, ch := movedStore(t, "x-1--a.md")
	putFile(t, root, "a/b/x-1--new.md", "title: New\nstatus: todo\n", "")
	if err := c.Delete("x-1", nil); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, c, "x-1"); got.Title != "New" {
		t.Errorf("x-1 shows %q, want the other file", got.Title)
	}
	if got := eventsOf(ch, "x-1"); !slices.Equal(got, []EventType{EventUpdated}) {
		t.Errorf("events = %v, want one update", got)
	}
}

func TestDeleteOfADuplicateIDIsRefusedWhenTheOtherFileIsUnreadable(t *testing.T) {
	c, root, _ := duplicateStore(t)
	conflictFile(t, filepath.Join(root, "x-1--a.md"))
	wantRefusal(t, c, c.Delete("x-1", nil), filepath.Join(root, "x-1--a.md"))
	wantFiles(t, root, "x-1--a.md", "x-1--b.md", "x-2--c.md")
	if entries, err := c.Trashed(); err != nil || len(entries) != 0 {
		t.Errorf("trash = %v, %v, want it empty", entries, err)
	}
}

// The deletes of one run share one list of the files; each finds its own.
func TestDeleteRunShowsTheOtherFileOfEachID(t *testing.T) {
	c, root := setupTestCore(t)
	for _, name := range []string{"x-1--a.md", "x-1--b.md", "x-11--a.md", "x-2--a.md", "sub/x-2--b.md"} {
		putFile(t, root, name, "title: "+filepath.Base(name)+"\nstatus: todo\n", "")
	}
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	var run DeleteRun
	for _, id := range []string{"x-1", "x-2", "x-11"} {
		if err := c.DeleteIn(&run, id, nil); err != nil {
			t.Fatal(err)
		}
	}
	// In path order sub/ comes before x-2--a.md, so that one was shown.
	wantFiles(t, root, "x-1--a.md", "sub/x-2--b.md")
	if a, b := mustGet(t, c, "x-1").Title, mustGet(t, c, "x-2").Title; a != "x-1--a.md" || b != "x-2--b.md" {
		t.Errorf("shown are %q and %q, want the files that are left", a, b)
	}
}
