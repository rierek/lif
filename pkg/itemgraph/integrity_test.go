package itemgraph

import (
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/integrity"
	"github.com/rierek/lif/pkg/itemcore"
)

// Commits are looked up in the repository of the configuration file. With a
// clone of its own below it, the code and its commits are elsewhere.
func TestIntegrityLooksUpCommitsInTheStoresRepository(t *testing.T) {
	dir := t.TempDir()
	git := func(args ...string) string {
		t.Helper()
		out, err := exec.Command("git", append([]string{"-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"}, args...)...).CombinedOutput()
		if err != nil {
			t.Fatalf("git %v: %v: %s", args, err, out)
		}
		return strings.TrimSpace(string(out))
	}
	git("init", "-q")
	git("commit", "-q", "--allow-empty", "-m", "c")
	write := func(name, content string) {
		t.Helper()
		path := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(".lif.yml", "lif:\n    require_fields_on:\n        completed: [commit]\n")
	for id, sha := range map[string]string{"a": git("rev-parse", "HEAD"), "b": "deadbeef"} {
		write(".lif/"+id+"--x.md", "---\ntitle: T\nstatus: completed\ntype: task\ncommit: "+sha+"\n---\n")
	}
	cfg, err := config.Load(filepath.Join(dir, ".lif.yml"))
	if err != nil {
		t.Fatal(err)
	}
	core := itemcore.New(filepath.Join(dir, ".lif"), cfg)
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}
	resolver := &CoreResolver{Core: core}
	commitFindings := func() (out []string) {
		for _, f := range resolver.Integrity().Findings {
			if f.Rule == integrity.CommitNotFound || f.Rule == integrity.CommitUnverified {
				out = append(out, f.Rule+" "+strings.Join(f.ItemIDs, ","))
			}
		}
		return out
	}

	if got := commitFindings(); !slices.Equal(got, []string{"commit-not-found b"}) {
		t.Errorf("findings = %v, want only b not found", got)
	}
	git("init", "-q", "repo")
	if got := commitFindings(); !slices.Equal(got, []string{"commit-unverified "}) {
		t.Errorf("findings with a clone below = %v, want one commit-unverified", got)
	}
}
