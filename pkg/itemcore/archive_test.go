package itemcore

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

// movedFiles are the two places of an item file, live and archived.
func movedFiles(c *Core, b *item.Item) (live, archived string) {
	name := filepath.Base(b.Path)
	return filepath.Join(c.Root(), name), filepath.Join(c.Root(), ArchiveDir, name)
}

func wantContent(t *testing.T, file string, want []byte) {
	t.Helper()
	got, err := os.ReadFile(file)
	if err != nil || !bytes.Equal(got, want) {
		t.Errorf("%s = %q, %v; want %q", file, got, err, want)
	}
}

func wantInvalid(t *testing.T, err error, text string) {
	t.Helper()
	var invalid *ValidationError
	if !errors.As(err, &invalid) || err.Error() != text {
		t.Errorf("error = %v, want the ValidationError %q", err, text)
	}
}

func TestArchiveRefusesAnUnfinishedItem(t *testing.T) {
	c, _ := setupTestCore(t)
	b := createTestItem(t, c, "x-1", "One", "todo")
	live, archived := movedFiles(c, b)
	want := "only finished items can be archived: x-1 has status todo"

	wantInvalid(t, c.CheckArchive("x-1", true), want)
	wantInvalid(t, c.Archive("x-1", nil), want)
	if _, err := os.Stat(live); err != nil {
		t.Errorf("the file moved: %v", err)
	}
	if _, err := os.Stat(archived); !os.IsNotExist(err) {
		t.Errorf("stat %s = %v, want not exist", archived, err)
	}
}

func TestMovesCompareIfMatchAndKeepTheFile(t *testing.T) {
	c, _ := setupTestCore(t)
	b := createTestItem(t, c, "x-1", "One", "completed")
	live, archived := movedFiles(c, b)
	content, err := os.ReadFile(live)
	if err != nil {
		t.Fatal(err)
	}
	etag := item.ETagOf(content)

	if err := c.CheckArchive("x-1", true); err != nil {
		t.Fatalf("CheckArchive() = %v", err)
	}
	wantContent(t, live, content) // the check moved nothing

	var mismatch *ETagMismatchError
	if err := c.Archive("x-1", new("stale")); !errors.As(err, &mismatch) {
		t.Fatalf("Archive(stale) = %v, want ETagMismatchError", err)
	}
	wantContent(t, live, content)

	if err := c.Archive("x-1", &etag); err != nil {
		t.Fatalf("Archive() = %v", err)
	}
	wantContent(t, archived, content)

	if err := c.Unarchive("x-1", new("stale")); !errors.As(err, &mismatch) {
		t.Fatalf("Unarchive(stale) = %v, want ETagMismatchError", err)
	}
	wantContent(t, archived, content)

	events, unsubscribe := c.Subscribe()
	defer unsubscribe()
	// Already there: no move, no event, whatever the etag says.
	if err := c.Archive("x-1", new("stale")); err != nil {
		t.Fatalf("Archive() of an archived item = %v", err)
	}
	if err := c.Unarchive("x-1", &etag); err != nil {
		t.Fatalf("Unarchive() = %v", err)
	}
	wantContent(t, live, content)

	batch := <-events
	if len(batch) != 1 || batch[0].Type != EventUpdated || batch[0].Item.Path != filepath.Base(live) {
		t.Errorf("events = %+v, want one UPDATED with the main path", batch)
	}
	if got, err := c.Get("x-1"); err != nil || got.ETag() != etag {
		t.Errorf("etag after = %v, %v; want %s", got, err, etag)
	}
}

func TestMovesKeepBothFilesWhenTheTargetExists(t *testing.T) {
	for _, archive := range []bool{true, false} {
		c, _ := setupTestCore(t)
		b := createTestItem(t, c, "x-1", "One", "completed")
		source, target := movedFiles(c, b)
		if !archive {
			if err := c.Archive("x-1", nil); err != nil {
				t.Fatal(err)
			}
			source, target = target, source
		}
		content, err := os.ReadFile(source)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
			t.Fatal(err)
		}
		other := []byte("another file\n")
		if err := os.WriteFile(target, other, 0644); err != nil {
			t.Fatal(err)
		}

		move, verb := c.Archive, "archive"
		if !archive {
			move, verb = c.Unarchive, "unarchive"
		}
		rel, err := filepath.Rel(c.Root(), target)
		if err != nil {
			t.Fatal(err)
		}
		want := "cannot " + verb + " x-1: " + filepath.ToSlash(rel) + " exists already"
		wantInvalid(t, c.CheckArchive("x-1", archive), want)
		wantInvalid(t, move("x-1", nil), want)
		wantContent(t, source, content)
		wantContent(t, target, other)
	}
}

func TestMoveErrorsNameNoServerPath(t *testing.T) {
	c, _ := setupTestCore(t)
	createTestItem(t, c, "x-1", "One", "completed")
	// A file where the archive folder belongs.
	dir := filepath.Join(c.Root(), ArchiveDir)
	if err := os.RemoveAll(dir); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(dir, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	for name, err := range map[string]error{"check": c.CheckArchive("x-1", true), "move": c.Archive("x-1", nil)} {
		if err == nil || strings.Contains(err.Error(), c.Root()) || !strings.HasPrefix(err.Error(), "cannot archive x-1: archive/") {
			t.Errorf("%s = %v, want a refusal that names the file relative to the store", name, err)
		}
	}
}

func TestETagCheckNamesNoServerPath(t *testing.T) {
	c, _ := setupTestCore(t)
	// A directory where the item file belongs cannot be read.
	dir := filepath.Join(c.Root(), "x-1--one.md")
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := c.checkMoveETag("x-1", dir, "any"); err == nil || strings.Contains(err.Error(), c.Root()) {
		t.Errorf("checkMoveETag() = %v, want an error without the server's path", err)
	}
}

func TestArchiveRefusesAWorktreeVersion(t *testing.T) {
	c, id, mainFile, _ := linkedItem(t)
	b, err := c.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	b.Status = "completed"
	if err := c.Update(b, nil); err != nil {
		t.Fatal(err)
	}

	err = c.Archive(id, nil)
	if err == nil || !strings.HasPrefix(err.Error(), "cannot move "+id+": it has changes in worktree ") {
		t.Errorf("Archive() = %v, want the worktree refusal", err)
	}
	if _, err := os.Stat(mainFile); err != nil {
		t.Errorf("the file moved: %v", err)
	}
}

func TestArchiveRefusesAnUnsavedItem(t *testing.T) {
	c, _ := setupTestCore(t)
	b := createTestItem(t, c, "x-1", "One", "completed")
	b.Title = "Not saved"
	if err := c.Update(b, nil, WithPersist(false)); err != nil {
		t.Fatal(err)
	}
	wantInvalid(t, c.Archive("x-1", nil), "cannot move x-1: it has not been saved to a file")
}
