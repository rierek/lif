package graph

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/rierek/lif/internal/worktree"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
)

// linkedWorktree is a resolver with a repository that has one worktree, which
// changes the returned item.
func linkedWorktree(t *testing.T) (r *Resolver, core *itemcore.Core, b *item.Item, wt *worktree.Worktree, git func(...string)) {
	t.Helper()
	r, core = setupTestResolver(t)
	// git answers with resolved paths; a temporary folder may be reached over a link (macOS).
	resolved := func(dir string) string {
		dir, err := filepath.EvalSymlinks(dir)
		if err != nil {
			t.Fatal(err)
		}
		return dir
	}
	repo := t.TempDir()
	git = func(args ...string) {
		t.Helper()
		args = append([]string{"-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null"}, args...)
		if out, err := exec.Command("git", args...).CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v: %s", args, err, out)
		}
	}
	git("init", "-q", "-b", "main")
	git("commit", "-q", "--allow-empty", "-m", "init")
	r.WorktreeMgr = worktree.NewManager(repo, resolved(t.TempDir()), "main", "")
	wt, err := r.WorktreeMgr.Create("locked")
	if err != nil {
		t.Fatal(err)
	}
	b = &item.Item{ID: "beans-b", Slug: "b", Title: "B", Status: "todo", Type: "task"}
	if err := core.Create(b); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(core.Root(), b.Path))
	if err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(wt.Path, filepath.Base(core.Root()))
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, b.Path), append(data, "worktree text\n"...), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := core.WatchWorktreeItems(wt.Path); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(core.UnwatchAllWorktrees)
	return r, core, b, wt, git
}

// A worktree that is moved away and back is watched again once it is listed.
func TestReturnedWorktreeIsWatchedAgain(t *testing.T) {
	r, core, b, wt, _ := linkedWorktree(t)
	if err := os.Rename(wt.Path, wt.Path+"-away"); err != nil {
		t.Fatal(err)
	}
	if err := core.SaveItem(b.ID); err != nil { // any write drops the gone worktree
		t.Fatal(err)
	}
	if got := core.WorktreeForItem(b.ID); got != "" {
		t.Fatalf("still linked to %q", got)
	}
	if err := os.Rename(wt.Path+"-away", wt.Path); err != nil {
		t.Fatal(err)
	}

	if _, err := r.Query().Worktrees(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got := core.WorktreeForItem(b.ID); got != wt.Path {
		t.Errorf("linked to %q, want %q", got, wt.Path)
	}
}

// A worktree that git refuses to remove stays watched.
func TestRemoveWorktreeFailureKeepsWorktreeState(t *testing.T) {
	r, core, b, wt, git := linkedWorktree(t)
	git("worktree", "lock", wt.Path)

	if _, err := r.Mutation().RemoveWorktree(context.Background(), wt.ID); err == nil {
		t.Fatal("removing a locked worktree succeeded")
	}
	if got := core.WorktreeForItem(b.ID); got != wt.Path {
		t.Errorf("linked to %q, want %q", got, wt.Path)
	}
}
