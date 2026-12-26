package itemcore

import (
	"errors"
	"os"
	"slices"
	"testing"
)

const dotID = ".dotfiles-ab12"

func newDotTrashCore(t *testing.T) *Core {
	t.Helper()
	c := newTestCore(t, ".dotfiles-", map[string]string{
		dotID + "--target.md": "---\n# " + dotID + "\ntitle: Target\nstatus: todo\ntype: task\n---\n",
	})
	writeAttachment(t, c, dotID, "DESIGN.md", "# Design\n")
	if err := c.Delete(dotID, nil); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	return c
}

func wantListed(t *testing.T, c *Core, n int) {
	t.Helper()
	entries, err := c.Trashed()
	if err != nil || len(entries) != n || n == 1 && entries[0].ID != dotID {
		t.Fatalf("Trashed() = %v, %v; want %d entries of %s", entries, err, n, dotID)
	}
}

// A store whose prefix starts with a dot (lif init in ~/.dotfiles) must be able
// to list, restore and remove what it deleted.
func TestTrash_dotPrefixID(t *testing.T) {
	c := newDotTrashCore(t)
	wantListed(t, c, 1)
	if _, _, err := c.Restore("ab12"); err != nil {
		t.Fatalf("Restore: %v", err)
	}
	if _, err := c.Get(dotID); err != nil {
		t.Fatalf("Get after restore: %v", err)
	}
	wantListed(t, c, 0)

	for name, remove := range map[string]func(*Core) error{
		"purge": func(c *Core) error { return c.PurgeTrashed(dotID) },
		"empty": func(c *Core) error { _, err := c.EmptyTrash(nil); return err },
	} {
		c := newDotTrashCore(t)
		if err := remove(c); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if _, err := os.Lstat(trashPath(c, dotID)); !os.IsNotExist(err) {
			t.Errorf("%s: the folder stayed: %v", name, err)
		}
	}
}

// Without a trash.json that names it, a dot folder is no item.
func TestTrash_dotFolderWithoutItsRecordIsLeftAlone(t *testing.T) {
	for name, record := range map[string]string{"no record": "", "record of another ID": `{"id":"tp-aaaa"}`} {
		t.Run(name, func(t *testing.T) {
			c := newDotTrashCore(t)
			dir := trashPath(c, ".hidden")
			if err := os.Mkdir(dir, 0755); err != nil {
				t.Fatal(err)
			}
			if record != "" {
				if err := os.WriteFile(trashPath(c, ".hidden", trashMetaFile), []byte(record), 0644); err != nil {
					t.Fatal(err)
				}
			}
			entries, err := c.Trashed()
			if err != nil || slices.ContainsFunc(entries, func(e TrashEntry) bool { return e.ID != dotID }) {
				t.Errorf("Trashed() = %v, %v; want no entry for .hidden", entries, err)
			}
			if err := c.PurgeTrashed(".hidden"); !errors.Is(err, ErrNotFound) {
				t.Errorf("PurgeTrashed = %v, want ErrNotFound", err)
			}
			if _, err := c.EmptyTrash(nil); err != nil {
				t.Fatal(err)
			}
			if _, err := os.Stat(dir); err != nil {
				t.Errorf("the dot folder is gone: %v", err)
			}
		})
	}
}

// PurgeTrashed takes what the user typed: it must not reach beyond one folder
// of the trash. A backslash is a separator on Windows only; elsewhere the name
// is just unknown.
func TestPurgeTrashed_refusesPaths(t *testing.T) {
	for _, id := range []string{"", ".", "..", "sub/inner", `sub\inner`, "../trash-sibling", "./" + dotID, dotID + "/attachments"} {
		t.Run(id, func(t *testing.T) {
			c := newDotTrashCore(t)
			kept := []string{trashPath(c, "sub", "inner"), trashPath(c, "..", "trash-sibling"), trashPath(c, dotID, trashAttachments)}
			for _, p := range kept {
				if err := os.MkdirAll(p, 0755); err != nil {
					t.Fatal(err)
				}
			}
			if err := c.PurgeTrashed(id); !errors.Is(err, ErrNotFound) {
				t.Errorf("PurgeTrashed(%q) = %v, want ErrNotFound", id, err)
			}
			for _, p := range kept {
				if _, err := os.Stat(p); err != nil {
					t.Errorf("PurgeTrashed(%q) removed %s", id, p)
				}
			}
		})
	}
}

// A delete that died before writing trash.json leaves a folder that holds the
// ID back: naming it must clear it, the empty-all sweep must not.
func TestTrash_dotPrefixLeftoverIsPurgedByName(t *testing.T) {
	c := newDotTrashCore(t)
	const left = ".dotfiles-cd34"
	if err := os.Mkdir(trashPath(c, left), 0755); err != nil {
		t.Fatal(err)
	}
	if _, err := c.EmptyTrash(nil); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(trashPath(c, left)); err != nil {
		t.Fatalf("empty-all removed the dot folder: %v", err)
	}
	if err := c.PurgeTrashed(left); err != nil {
		t.Fatalf("PurgeTrashed: %v", err)
	}
	if _, err := os.Lstat(trashPath(c, left)); !os.IsNotExist(err) {
		t.Errorf("the leftover stayed: %v", err)
	}
}

// Windows reads "name." and "name " as "name".
func TestTrash_refusesNamesEndingInDotOrSpace(t *testing.T) {
	for _, name := range []string{dotID + ".", dotID + " "} {
		t.Run(name, func(t *testing.T) {
			c := newDotTrashCore(t)
			if err := os.Mkdir(trashPath(c, name), 0755); err != nil {
				t.Skipf("no such names here: %v", err)
			}
			if err := c.PurgeTrashed(name); !errors.Is(err, ErrNotFound) {
				t.Errorf("PurgeTrashed(%q) = %v, want ErrNotFound", name, err)
			}
			wantListed(t, c, 1)
		})
	}
}
