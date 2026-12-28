package commands

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A folder below the top of a repository can get the files of a bare repository
// with a pull. Git goes by its config, which names a command.
func TestServeRunsNoCommandOfAPulledGitConfig(t *testing.T) {
	marker := filepath.ToSlash(filepath.Join(t.TempDir(), "ran"))
	p := startServeProcessWith(t, func(project, _ string) {
		for from, to := range map[string]string{".git/HEAD": "HEAD", ".git/objects": "objects", ".git/refs": "refs"} {
			if err := os.Rename(filepath.Join(project, from), filepath.Join(project, to)); err != nil {
				t.Fatal(err)
			}
		}
		if err := os.RemoveAll(filepath.Join(project, ".git")); err != nil {
			t.Fatal(err)
		}
		writeFixtureFile(t, filepath.Join(project, "config"), "[core]\n\trepositoryformatversion = 0\n\tworktree = .\n\tfsmonitor = \"touch '"+marker+"'; false\"\n")
	})
	for _, query := range []string{`{ listFiles(prefix: \"\") { path } }`, `{ fileChanges { path } }`, `{ worktrees { id } }`} {
		if status, body, _ := p.do(t, "POST", "/api/graphql", "", "", `{"query":"`+query+`"}`); status != 200 {
			t.Errorf("%s: status %d, %s", query, status, body)
		}
		if err := os.Remove(marker); err == nil {
			t.Errorf("%s ran the command of the pulled config", query)
		}
	}
}

func TestServeShowsNoFileBehindAPulledLink(t *testing.T) {
	p := startServeProcessWith(t, func(project, _ string) {
		secret := filepath.Join(t.TempDir(), "secret.txt")
		writeFixtureFile(t, secret, "TOP SECRET")
		writeFixtureFile(t, filepath.Join(project, ".lif", "x-a--a.md"), "---\ntitle: Mine\nstatus: todo\n---\n")
		if err := os.Symlink(secret, filepath.Join(project, ".lif", "x-b--b.md")); err != nil {
			t.Skipf("no links here: %v", err)
		}
	})
	status, body, _ := p.do(t, "POST", "/api/graphql", "", "", `{"query":"{ items { title body } }"}`)
	if status != 200 || !strings.Contains(body, "Mine") || strings.Contains(body, "TOP SECRET") {
		t.Errorf("status %d, %s, want the item and no text of the file outside", status, body)
	}
	if !strings.Contains(p.log, `"x-b--b.md"`) {
		t.Errorf("the log does not name the file left out:\n%s", p.log)
	}
}
