package itemcore

import (
	"path/filepath"
	"strings"
	"testing"
)

// linkingItem is "eb", waiting for target and "ec", changed in a worktree.
func linkingItem(t *testing.T, target string) (core *Core, mainFile, wtFile string) {
	t.Helper()
	core, itemsDir := setupTestCore(t)
	createTestItem(t, core, "ea", "A", "todo")
	createTestItem(t, core, "ec", "C", "todo")
	b := createTestItem(t, core, "eb", "Waiting", "todo")
	b.BlockedBy = []string{target, "ec"}
	if err := core.Update(b, nil); err != nil {
		t.Fatal(err)
	}
	wt := t.TempDir()
	wtFile = worktreeCopy(t, itemsDir, wt, b.Path, "\nworktree text\n")
	if err := core.WatchWorktreeItems(wt); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(core.UnwatchAllWorktrees)
	return core, filepath.Join(itemsDir, b.Path), wtFile
}

// deleteWithLinks deletes an item as CoreResolver.DeleteItem does.
func deleteWithLinks(c *Core, id string) error {
	if _, err := c.RemoveLinksTo(id); err != nil {
		return err
	}
	return c.Delete(id)
}

// checkFile says whether the file names target and keeps only its own text.
func checkFile(t *testing.T, path, target string, linked, worktreeText bool) {
	t.Helper()
	got := contentOf(t, path)
	if strings.Contains(got, "- "+target+"\n") != linked || strings.Contains(got, "worktree text") != worktreeText ||
		!strings.Contains(got, "- ec\n") {
		t.Errorf("%s: want link to %s %v, worktree text %v:\n%s", path, target, linked, worktreeText, got)
	}
}

func TestLinkRemovalKeepsWorktreeTextOutOfMain(t *testing.T) {
	for _, tc := range []struct {
		name, target string
		remove       func(*Core) error
	}{
		{"delete", "ea", func(c *Core) error { return deleteWithLinks(c, "ea") }},
		{"remove links to", "ea", func(c *Core) error { _, err := c.RemoveLinksTo("ea"); return err }},
		{"fix broken links", "nope", func(c *Core) error {
			n, err := c.FixBrokenLinks()
			if n != 1 {
				t.Errorf("fixed %d, want 1", n)
			}
			return err
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			core, mainFile, wtFile := linkingItem(t, tc.target)
			if err := tc.remove(core); err != nil {
				t.Fatal(err)
			}
			checkFile(t, mainFile, tc.target, false, false)
			checkFile(t, wtFile, tc.target, false, true)
		})
	}
}
