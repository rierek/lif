package itemcore

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/fsnotify/fsnotify"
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
		{"delete", "ea", func(c *Core) error { return c.Delete("ea", nil) }},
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

// A delete takes the link from whichever file holds it, and a restore puts it
// back there and nowhere else.
func TestDeleteAndRestoreLinkOfWorktreeItem(t *testing.T) {
	for _, tc := range []struct {
		name               string
		inMain, inWorktree bool
	}{
		{"both", true, true},
		{"worktree only", false, true},
		{"main only", true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			core, mainFile, wtFile := linkingItem(t, "ea")
			for path, keep := range map[string]bool{mainFile: tc.inMain, wtFile: tc.inWorktree} {
				if !keep {
					content := strings.Replace(contentOf(t, path), "    - ea\n", "", 1)
					if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
						t.Fatal(err)
					}
				}
			}

			if err := core.Delete("ea", nil); err != nil {
				t.Fatal(err)
			}
			checkFile(t, mainFile, "ea", false, false)
			checkFile(t, wtFile, "ea", false, true)

			_, lost, err := core.Restore("ea")
			if err != nil || len(lost) != 0 {
				t.Fatalf("Restore() lost %v, err %v", lost, err)
			}
			checkFile(t, mainFile, "ea", tc.inMain, false)
			checkFile(t, wtFile, "ea", tc.inWorktree, true)
		})
	}
}

// Another process deletes the file of an item just before its broken link is
// repaired: the watcher still finds the item to drop.
func TestLinkRepairLeavesAGoneFileToTheWatcher(t *testing.T) {
	core, _ := startedCore(t)
	b := createTestItem(t, core, "eb", "Waiting", "todo")
	b.BlockedBy = []string{"nope"}
	if err := core.Update(b, nil); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(core.Root(), b.Path)
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}

	if _, err := core.FixBrokenLinks(); err != nil {
		t.Fatal(err)
	}
	core.handleChanges(map[string]fsnotify.Op{path: fsnotify.Remove})

	if _, err := core.Get("eb"); err == nil {
		t.Error("the item is still loaded after its file went")
	}
}
