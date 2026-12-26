package itemcore

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/item"
)

const raceID = "x-race"

// hideInRename sets the store up as a listing sees it that is read while another
// process renames the file of raceID to a new slug: the listing holds neither
// name, and the new one is there before the walk ends. It returns that new
// path. The rename comes when the walk reaches the other item's file, which is
// after the folder was listed.
func hideInRename(t *testing.T, dir, content string) string {
	t.Helper()
	old := filepath.Join(dir, raceID+"--race.md")
	between := filepath.Join(dir, raceID+".between")
	renamed := filepath.Join(dir, raceID+"--winner.md")
	if err := os.Rename(old, between); err != nil {
		t.Fatal(err)
	}
	if content != "" {
		if err := os.WriteFile(between, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	// Long ago, so that the rename below changes the folder's time on any clock.
	past := time.Now().Add(-time.Hour)
	if err := os.Chtimes(dir, past, past); err != nil {
		t.Fatal(err)
	}
	beforeVisitHook = func(path string) {
		if filepath.Base(path) != "x-aaaa--other.md" {
			return
		}
		beforeVisitHook = nil
		if err := os.Rename(between, renamed); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() { beforeVisitHook = nil })
	return renamed
}

func raceStore(t *testing.T) (*Core, string) {
	t.Helper()
	c, dir := setupTestCore(t)
	putFile(t, dir, "x-aaaa--other.md", "title: Other\nstatus: todo\n", "")
	// Finished, so that it may be archived too.
	putFile(t, dir, raceID+"--race.md", "title: Race\nstatus: completed\n", "")
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	return c, dir
}

// A command that loads the store while another one renames a file finds the item.
func TestLoadFindsAnItemRenamedWhileItsFolderIsListed(t *testing.T) {
	c, dir := raceStore(t)
	renamed := hideInRename(t, dir, "")
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	b, err := c.Get(raceID)
	if err != nil {
		t.Fatalf("Get = %v, want the renamed item", err)
	}
	if got := filepath.Join(c.Root(), b.Path); got != renamed {
		t.Errorf("path %s, want %s", got, renamed)
	}
	if dups := c.DuplicateIDs(); len(dups) != 0 {
		t.Errorf("duplicates %v", dups)
	}
}

// A store that had the item, as a server has, and loses against a writer that
// renamed the file: an update, an archive and a delete are told of the conflict,
// and the store goes on with the item.
func TestLoserOfARenamingWriteGetsTheConflict(t *testing.T) {
	writes := map[string]func(c *Core, b *item.Item, etag string) error{
		"update": func(c *Core, b *item.Item, etag string) error {
			b.Title = "Loser"
			return c.Update(b, &etag)
		},
		"archive": func(c *Core, _ *item.Item, etag string) error { return c.Archive(raceID, &etag) },
		"delete":  func(c *Core, _ *item.Item, etag string) error { return c.Delete(raceID, &etag) },
	}
	for name, write := range writes {
		t.Run(name, func(t *testing.T) {
			c, dir := raceStore(t)
			b, err := c.Get(raceID)
			if err != nil {
				t.Fatal(err)
			}
			etag := b.ETag()
			renamed := hideInRename(t, dir, "---\ntitle: Winner\nstatus: completed\n---\n")

			err = write(c, b, etag)
			var mismatch *ETagMismatchError
			if !errors.As(err, &mismatch) {
				t.Errorf("error = %v, want an ETagMismatchError", err)
			}
			if _, err := os.Stat(renamed); err != nil {
				t.Errorf("the winner's file: %v", err)
			}
			if _, err := c.Get(raceID); err != nil {
				t.Errorf("after the refused write the store has no item: %v", err)
			}
		})
	}
}

// The lookup a save and a link edit go by finds a file that is renamed while its
// folder is listed: else a link would stay in it.
func TestALookupFindsAFileRenamedWhileItsFolderIsListed(t *testing.T) {
	c, dir := raceStore(t)
	renamed := hideInRename(t, dir, "")
	c.mu.Lock()
	defer c.mu.Unlock()
	if got := c.findMainItemFile(raceID); got != renamed {
		t.Errorf("findMainItemFile = %q, want %q", got, renamed)
	}
}

// A file that is renamed and renamed back while the walks run is found under the
// name it has, not under the one it had in between.
func TestALookupGivesTheNameAFileHasNotOneItHadBetween(t *testing.T) {
	c, dir := raceStore(t)
	first := filepath.Join(dir, raceID+"--race.md")
	between := filepath.Join(dir, raceID+"--winner.md")
	past := time.Now().Add(-time.Hour)
	if err := os.Chtimes(dir, past, past); err != nil {
		t.Fatal(err)
	}
	beforeVisitHook = func(path string) {
		to := between
		switch path {
		case first:
		case between:
			to = first
		default:
			return
		}
		if err := os.Rename(path, to); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() { beforeVisitHook = nil })
	c.mu.Lock()
	defer c.mu.Unlock()
	if got := c.movedFile(raceID); got != first {
		t.Errorf("movedFile = %q, want %q", got, first)
	}
}

// An item whose file is gone stays "not found".
func TestAGoneItemStaysNotFound(t *testing.T) {
	c, dir := raceStore(t)
	if err := os.Remove(filepath.Join(dir, raceID+"--race.md")); err != nil {
		t.Fatal(err)
	}
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	if _, err := c.Get(raceID); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get = %v, want ErrNotFound", err)
	}
}
