package graph

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/rierek/lif/internal/worktree"
	"github.com/rierek/lif/pkg/item"
)

// A worktree that git refuses to remove stays watched.
func TestRemoveWorktreeFailureKeepsWorktreeState(t *testing.T) {
	r, core := setupTestResolver(t)
	repo := t.TempDir()
	git := func(args ...string) {
		t.Helper()
		args = append([]string{"-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null"}, args...)
		if out, err := exec.Command("git", args...).CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v: %s", args, err, out)
		}
	}
	git("init", "-q", "-b", "main")
	git("commit", "-q", "--allow-empty", "-m", "init")
	r.WorktreeMgr = worktree.NewManager(repo, t.TempDir(), "main", "")
	wt, err := r.WorktreeMgr.Create("locked")
	if err != nil {
		t.Fatal(err)
	}
	git("worktree", "lock", wt.Path)

	b := &item.Item{ID: "beans-b", Slug: "b", Title: "B", Status: "todo", Type: "task"}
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

	if _, err := r.Mutation().RemoveWorktree(context.Background(), wt.ID); err == nil {
		t.Fatal("removing a locked worktree succeeded")
	}
	if got := core.WorktreeForItem(b.ID); got != wt.Path {
		t.Errorf("linked to %q, want %q", got, wt.Path)
	}
}
