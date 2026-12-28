package commands

import (
	"os"
	"path/filepath"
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
