package gitutil

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

const absentCommit = "abcdef6789012345678901234567890123456789"

// pulledRepository is a folder of a clone that a pull made look like a bare
// repository, with a config that names commands. Each creates marker.
func pulledRepository(t *testing.T, config string) (dir string) {
	t.Helper()
	top := t.TempDir()
	if out, err := exec.Command("git", "-C", top, "init", "-q").CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	dir = filepath.Join(top, "project")
	for _, name := range []string{"objects", "refs"} {
		if err := os.MkdirAll(filepath.Join(dir, name), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for name, content := range map[string]string{"HEAD": "ref: refs/heads/main\n", "config": config} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func TestNoCommandOfAPulledConfigRuns(t *testing.T) {
	marker := filepath.ToSlash(filepath.Join(t.TempDir(), "ran"))
	fetching := pulledRepository(t, fmt.Sprintf(`[core]
	repositoryformatversion = 1
	sshCommand = "touch '%s'; false"
[extensions]
	partialClone = origin
[remote "origin"]
	url = ssh://host/x
	promisor = true
`, marker))
	watching := pulledRepository(t, fmt.Sprintf(`[core]
	repositoryformatversion = 0
	worktree = .
	fsmonitor = "touch '%s'; false"
`, marker))
	for name, call := range map[string]func(){
		"CommitsExist":  func() { CommitsExist(fetching, []string{absentCommit}) },
		"ResolveCommit": func() { _, _ = ResolveCommit(fetching, absentCommit) },
		"FileChanges":   func() { _, _ = FileChanges(watching) },
		"HasChanges":    func() { HasChanges(watching) },
	} {
		call()
		if err := os.Remove(marker); err == nil {
			t.Errorf("%s ran the command of the pulled config", name)
		}
	}
}

// Git before 2.38 ignores safe.bareRepository, so lif does not start it.
func TestNoGitInAFolderThatLooksLikeABareRepository(t *testing.T) {
	dir := pulledRepository(t, "")
	below := filepath.Join(dir, "docs")
	if err := os.Mkdir(below, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, d := range []string{dir, below} {
		if err := Command(d, "--version").Run(); err == nil {
			t.Errorf("git ran in %s", d)
		}
		if err := DiscardFileChange(d, "a", true); err == nil || !strings.Contains(err.Error(), "looks like a bare Git repository") {
			t.Errorf("DiscardFileChange = %v, want the reason", err)
		}
	}
	// The top of a repository is what git finds first.
	if err := os.Mkdir(filepath.Join(below, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := Command(below, "--version").Run(); err != nil {
		t.Errorf("%v in a repository of its own", err)
	}
}
