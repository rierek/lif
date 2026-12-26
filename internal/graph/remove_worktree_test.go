package graph

import (
	"bytes"
	"context"
	"os"
	"os/exec"
	"runtime"
	"testing"
	"time"

	"github.com/rierek/lif/internal/terminal"
	"github.com/rierek/lif/internal/worktree"
)

// Windows cannot delete a directory that a process is using, so RemoveWorktree
// has to end the worktree's shell and run command before it removes the directory.
func TestRemoveWorktree_ClosesSessionsFirst(t *testing.T) {
	// A run command with a child process, and the output that shows the child runs.
	runCommand, started := "echo started; sleep 60", "started"
	if runtime.GOOS == "windows" {
		runCommand, started = "ping -n 60 127.0.0.1", "127.0.0.1"
	}

	tests := []struct {
		name   string
		suffix string
		open   func(mgr *terminal.Manager, id, dir string) (*terminal.Session, error)
		output string // wait for this before removing the worktree
	}{
		{"shell", "", func(mgr *terminal.Manager, id, dir string) (*terminal.Session, error) {
			return mgr.Create(id, dir, 80, 24)
		}, ""},
		{"run command", RunSessionSuffix, func(mgr *terminal.Manager, id, dir string) (*terminal.Session, error) {
			return mgr.CreateWithCommand(id, dir, 80, 24, runCommand)
		}, started},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo := initGitRepo(t)
			resolver, _ := setupTestResolver(t)
			resolver.WorktreeMgr = worktree.NewManager(repo, t.TempDir(), "main", "")
			resolver.TerminalMgr = terminal.NewManager(nil)
			t.Cleanup(resolver.TerminalMgr.Shutdown)

			wt, err := resolver.WorktreeMgr.Create("feature")
			if err != nil {
				t.Fatalf("create worktree: %v", err)
			}
			sess, err := tt.open(resolver.TerminalMgr, wt.ID+tt.suffix, wt.Path)
			if err != nil {
				t.Fatalf("open session: %v", err)
			}
			waitForOutput(t, sess, tt.output)

			if _, err := resolver.Mutation().RemoveWorktree(context.Background(), wt.ID); err != nil {
				t.Fatalf("RemoveWorktree() error = %v", err)
			}
			if _, err := os.Stat(wt.Path); !os.IsNotExist(err) {
				t.Errorf("worktree directory still exists (stat error %v)", err)
			}
			if resolver.TerminalMgr.Get(wt.ID+tt.suffix) != nil {
				t.Error("the session is still open")
			}
		})
	}
}

// The main workspace has sessions too, but it is not a worktree.
func TestRemoveWorktree_UnknownIDKeepsSessions(t *testing.T) {
	const id = CentralSessionID
	resolver, _ := setupTestResolver(t)
	resolver.WorktreeMgr = worktree.NewManager(initGitRepo(t), t.TempDir(), "main", "")
	resolver.TerminalMgr = terminal.NewManager(nil)
	dir := t.TempDir()
	t.Cleanup(resolver.TerminalMgr.Shutdown)

	for _, sessionID := range []string{id, id + RunSessionSuffix} {
		if _, err := resolver.TerminalMgr.Create(sessionID, dir, 80, 24); err != nil {
			t.Fatalf("open session: %v", err)
		}
	}

	if _, err := resolver.Mutation().RemoveWorktree(context.Background(), id); err == nil {
		t.Fatal("RemoveWorktree() error = nil, want an error for an unknown worktree")
	}
	for _, sessionID := range []string{id, id + RunSessionSuffix} {
		if resolver.TerminalMgr.Get(sessionID) == nil {
			t.Errorf("session %q was closed", sessionID)
		}
	}
}

// initGitRepo creates a git repository with one commit.
func initGitRepo(t *testing.T) string {
	t.Helper()
	repo := t.TempDir()
	for _, args := range [][]string{
		{"init", "-q", "-b", "main"},
		// Overriding core.hooksPath keeps a global hook from vetoing the commit.
		{"-c", "user.name=Test", "-c", "user.email=test@test.com", "-c", "core.hooksPath=/dev/null",
			"commit", "-q", "--allow-empty", "-m", "initial"},
	} {
		cmd := exec.Command("git", args...)
		cmd.Dir = repo
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v: %s", args, err, out)
		}
	}
	return repo
}

// waitForOutput waits until the session has printed want.
func waitForOutput(t *testing.T, sess *terminal.Session, want string) {
	t.Helper()
	got, output := sess.Attach()
	timeout := time.After(20 * time.Second)
	for !bytes.Contains(got, []byte(want)) {
		select {
		case data := <-output:
			got = append(got, data...)
		case <-timeout:
			t.Fatalf("no %q in the session's output: %q", want, got)
		}
	}
}
