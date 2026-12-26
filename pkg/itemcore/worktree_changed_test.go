package itemcore

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/fsnotify/fsnotify"
)

func runGit(t *testing.T, dir string, args ...string) {
	t.Helper()
	cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
}

// commitAll commits all of dir. The message names dir: two branches that commit
// the same tree in the same second would otherwise make the same commit.
func commitAll(t *testing.T, dir string) {
	t.Helper()
	runGit(t, dir, "add", "-A")
	runGit(t, dir, "commit", "-q", "-m", dir)
}

// forkedStore is a store in a git repository with the items "aa" and "bb", and
// two worktrees that branched off it and changed nothing.
func forkedStore(t *testing.T) (core *Core, itemsDir, wt, other string) {
	t.Helper()
	core, itemsDir = setupTestCore(t)
	repo := filepath.Dir(itemsDir)
	runGit(t, repo, "init", "-q", "-b", "main")
	runGit(t, repo, "config", "user.name", "Test")
	runGit(t, repo, "config", "user.email", "test@test.com")
	// Git for Windows turns autocrlf on, which checks files out with CRLF.
	runGit(t, repo, "config", "core.autocrlf", "false")
	createTestItem(t, core, "aa", "A", "todo")
	createTestItem(t, core, "bb", "B", "todo")
	commitAll(t, repo)
	root := t.TempDir()
	wt, other = filepath.Join(root, "a"), filepath.Join(root, "b")
	runGit(t, repo, "worktree", "add", "-q", "-b", "a", wt)
	runGit(t, repo, "worktree", "add", "-q", "-b", "b", other)
	t.Cleanup(core.UnwatchAllWorktrees)
	return core, itemsDir, wt, other
}

// completeOnMain completes the item on main and commits that.
func completeOnMain(t *testing.T, core *Core, id string) {
	t.Helper()
	b, err := core.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	b.Status = "completed"
	if err := core.Update(b, nil); err != nil {
		t.Fatal(err)
	}
	commitAll(t, filepath.Dir(core.Root()))
}

func watchWorktrees(t *testing.T, core *Core, wts ...string) {
	t.Helper()
	for _, wt := range wts {
		if err := core.WatchWorktreeItems(wt); err != nil {
			t.Fatal(err)
		}
	}
}

// assertShown checks the status shown for the item and the worktree it comes
// from, "" for main.
func assertShown(t *testing.T, core *Core, id, status, wt string) {
	t.Helper()
	b, err := core.Get(id)
	if err != nil {
		t.Fatalf("Get(%s) = %v", id, err)
	}
	if b.Status != status || core.WorktreeForItem(id) != wt || core.IsDirty(id) != (wt != "") {
		t.Errorf("%s: %s from %q, dirty %v; want %s from %q",
			id, b.Status, core.WorktreeForItem(id), core.IsDirty(id), status, wt)
	}
}

func itemFile(t *testing.T, core *Core, id string) string {
	t.Helper()
	b, err := core.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	return b.Path
}

// startInWorktree sets the worktree's copy of the item to in-progress.
func startInWorktree(t *testing.T, itemsDir, wt, name string) string {
	t.Helper()
	path := filepath.Join(wt, filepath.Base(itemsDir), name)
	content := strings.Replace(contentOf(t, path), "status: todo", "status: in-progress", 1)
	return writeWorktreeFile(t, itemsDir, wt, name, content)
}

func TestWorktreeBehindMainShowsMain(t *testing.T) {
	core, itemsDir, wt, _ := forkedStore(t)
	name := itemFile(t, core, "aa")
	completeOnMain(t, core, "aa")

	watchWorktrees(t, core, wt)
	assertShown(t, core, "aa", "completed", "")

	// A checkout or rebase writes files the worktree did not change.
	path := filepath.Join(wt, filepath.Base(itemsDir), name)
	core.handleWorktreeChanges(core.worktreeWatchers[wt], map[string]fsnotify.Op{path: fsnotify.Write})
	assertShown(t, core, "aa", "completed", "")
}

func TestWorktreeChangeShowsOverNewerMain(t *testing.T) {
	for _, committed := range []bool{false, true} {
		core, itemsDir, wt, _ := forkedStore(t)
		name := itemFile(t, core, "aa")
		startInWorktree(t, itemsDir, wt, name)
		if committed {
			commitAll(t, wt)
		}
		completeOnMain(t, core, "aa")
		completeOnMain(t, core, "bb")

		watchWorktrees(t, core, wt)

		assertShown(t, core, "aa", "in-progress", wt)
		assertShown(t, core, "bb", "completed", "")
	}
}

// The merge base does not move with a squash merge, so git still lists the item
// as changed when main holds the same text.
func TestSquashMergedWorktreeItemShowsMain(t *testing.T) {
	core, itemsDir, wt, _ := forkedStore(t)
	name := itemFile(t, core, "aa")
	startInWorktree(t, itemsDir, wt, name)
	commitAll(t, wt)
	repo := filepath.Dir(itemsDir)
	runGit(t, repo, "merge", "-q", "--squash", "a")
	commitAll(t, repo)
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}

	watchWorktrees(t, core, wt)

	if !core.worktreeWatchers[wt].changed["aa"] {
		t.Error("git does not list aa as changed: the test does not cover the squash merge")
	}
	assertShown(t, core, "aa", "in-progress", "")
}

func TestWorktreeWithoutMergeBaseComparesWithMain(t *testing.T) {
	core, _, wt, _ := forkedStore(t)
	runGit(t, wt, "checkout", "-q", "--orphan", "orphan")
	commitAll(t, wt)
	completeOnMain(t, core, "aa")

	watchWorktrees(t, core, wt)

	assertShown(t, core, "aa", "todo", wt)
	assertShown(t, core, "bb", "todo", "")
}

func TestUntrackedWorktreeItemShows(t *testing.T) {
	core, itemsDir, wt, _ := forkedStore(t)
	const content = "---\ntitle: New\nstatus: todo\n---\n"
	writeWorktreeFile(t, itemsDir, wt, "before--new.md", content)
	watchWorktrees(t, core, wt)
	assertShown(t, core, "before", "todo", wt)

	path := writeWorktreeFile(t, itemsDir, wt, "after--new.md", content)
	core.handleWorktreeChanges(core.worktreeWatchers[wt], map[string]fsnotify.Op{path: fsnotify.Create})
	assertShown(t, core, "after", "todo", wt)
}

func TestRenamedWorktreeItemMatchesByID(t *testing.T) {
	t.Run("renamed in the worktree", func(t *testing.T) {
		core, itemsDir, wt, _ := forkedStore(t)
		path := startInWorktree(t, itemsDir, wt, itemFile(t, core, "aa"))
		if err := os.Rename(path, filepath.Join(filepath.Dir(path), "aa--other.md")); err != nil {
			t.Fatal(err)
		}
		completeOnMain(t, core, "aa")
		watchWorktrees(t, core, wt)
		assertShown(t, core, "aa", "in-progress", wt)
	})

	t.Run("archived in the worktree", func(t *testing.T) {
		core, itemsDir, wt, _ := forkedStore(t)
		name := itemFile(t, core, "aa")
		path := startInWorktree(t, itemsDir, wt, name)
		watchWorktrees(t, core, wt)
		archived := writeWorktreeFile(t, itemsDir, wt, filepath.Join(ArchiveDir, name), contentOf(t, path))
		if err := os.Remove(path); err != nil {
			t.Fatal(err)
		}
		core.handleWorktreeChanges(core.worktreeWatchers[wt],
			map[string]fsnotify.Op{path: fsnotify.Remove, archived: fsnotify.Create})
		assertShown(t, core, "aa", "in-progress", wt)
	})

	t.Run("renamed and archived on main", func(t *testing.T) {
		core, itemsDir, wt, _ := forkedStore(t)
		if err := os.MkdirAll(filepath.Join(itemsDir, ArchiveDir), 0o755); err != nil {
			t.Fatal(err)
		}
		for from, to := range map[string]string{
			itemFile(t, core, "aa"): "aa--other.md",
			itemFile(t, core, "bb"): filepath.Join(ArchiveDir, "bb--b.md"),
		} {
			if err := os.Rename(filepath.Join(itemsDir, from), filepath.Join(itemsDir, to)); err != nil {
				t.Fatal(err)
			}
		}
		if err := core.Load(); err != nil {
			t.Fatal(err)
		}
		completeOnMain(t, core, "aa")
		completeOnMain(t, core, "bb")
		watchWorktrees(t, core, wt)
		assertShown(t, core, "aa", "completed", "")
		assertShown(t, core, "bb", "completed", "")
	})
}

func TestOnlyTheWorktreeThatChangedTheItemShows(t *testing.T) {
	for _, changedFirst := range []bool{true, false} {
		core, itemsDir, wt, other := forkedStore(t)
		name := itemFile(t, core, "aa")
		changed, untouched := wt, other
		if !changedFirst {
			changed, untouched = other, wt
		}
		startInWorktree(t, itemsDir, changed, name)
		completeOnMain(t, core, "aa")
		watchWorktrees(t, core, wt, other)
		assertShown(t, core, "aa", "in-progress", changed)

		path := filepath.Join(untouched, filepath.Base(itemsDir), name)
		core.handleWorktreeChanges(core.worktreeWatchers[untouched], map[string]fsnotify.Op{path: fsnotify.Write})
		assertShown(t, core, "aa", "in-progress", changed)

		core.UnwatchWorktreeItems(changed)
		assertShown(t, core, "aa", "completed", "")
	}
}

// Main merged the other worktree and moved on. That worktree's copy is behind
// main now, though no file of it changed since.
func TestRevertPassesOverMergedWorktree(t *testing.T) {
	for _, how := range []string{"unwatched", "file deleted"} {
		t.Run(how, func(t *testing.T) {
			core, itemsDir, wt, other := forkedStore(t)
			name := itemFile(t, core, "aa")
			path := startInWorktree(t, itemsDir, wt, name)
			startInWorktree(t, itemsDir, other, name)
			commitAll(t, other)
			watchWorktrees(t, core, other, wt)

			runGit(t, filepath.Dir(itemsDir), "merge", "-q", "b")
			mainFile := filepath.Join(itemsDir, name)
			content := strings.Replace(contentOf(t, mainFile), "status: in-progress", "status: completed", 1)
			if err := os.WriteFile(mainFile, []byte(content), 0o644); err != nil {
				t.Fatal(err)
			}

			if how == "unwatched" {
				core.UnwatchWorktreeItems(wt)
			} else {
				if err := os.Remove(path); err != nil {
					t.Fatal(err)
				}
				core.handleWorktreeChanges(core.worktreeWatchers[wt], map[string]fsnotify.Op{path: fsnotify.Remove})
			}
			assertShown(t, core, "aa", "completed", "")
		})
	}
}

func TestItemDeletedOnMain(t *testing.T) {
	core, itemsDir, wt, _ := forkedStore(t)
	startInWorktree(t, itemsDir, wt, itemFile(t, core, "bb"))
	for _, id := range []string{"aa", "bb"} {
		if err := core.Delete(id); err != nil {
			t.Fatal(err)
		}
	}
	commitAll(t, filepath.Dir(itemsDir))

	watchWorktrees(t, core, wt)

	if _, err := core.Get("aa"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get(aa) = %v, want ErrNotFound", err)
	}
	assertShown(t, core, "bb", "in-progress", wt)
}

func TestWorktreeTakesChangeBack(t *testing.T) {
	core, itemsDir, wt, _ := forkedStore(t)
	name := itemFile(t, core, "aa")
	path := startInWorktree(t, itemsDir, wt, name)
	completeOnMain(t, core, "aa")
	watchWorktrees(t, core, wt)
	assertShown(t, core, "aa", "in-progress", wt)

	runGit(t, wt, "checkout", "--", ".")
	core.handleWorktreeChanges(core.worktreeWatchers[wt], map[string]fsnotify.Op{path: fsnotify.Write})

	assertShown(t, core, "aa", "completed", "")
}

func TestWorktreeRevertsItsCommit(t *testing.T) {
	core, itemsDir, wt, _ := forkedStore(t)
	path := startInWorktree(t, itemsDir, wt, itemFile(t, core, "aa"))
	commitAll(t, wt)
	completeOnMain(t, core, "aa")
	watchWorktrees(t, core, wt)
	assertShown(t, core, "aa", "in-progress", wt)

	runGit(t, wt, "revert", "--no-edit", "HEAD")
	core.handleWorktreeChanges(core.worktreeWatchers[wt], map[string]fsnotify.Op{path: fsnotify.Write})

	assertShown(t, core, "aa", "completed", "")
}

// A rebase merge puts a copy of the worktree's commit on main, so the merge base
// stays where it was, as with a squash merge.
func TestRebaseMergedWorktreeItemShowsMain(t *testing.T) {
	core, itemsDir, wt, _ := forkedStore(t)
	startInWorktree(t, itemsDir, wt, itemFile(t, core, "aa"))
	commitAll(t, wt)
	completeOnMain(t, core, "bb") // else the pick is a fast-forward
	runGit(t, filepath.Dir(itemsDir), "cherry-pick", "a")
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}

	watchWorktrees(t, core, wt)

	if !core.worktreeWatchers[wt].changed["aa"] {
		t.Error("git does not list aa as changed: the test does not cover the rebase merge")
	}
	assertShown(t, core, "aa", "in-progress", "")
	assertShown(t, core, "bb", "completed", "")
}
