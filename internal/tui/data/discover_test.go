package data

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/rierek/lif/pkg/config"
)

func TestDiscoverFindsConfigUpward(t *testing.T) {
	repo := newTestRepo(t)

	sub := filepath.Join(repo, "a", "b", "c")
	if err := os.MkdirAll(sub, 0o755); err != nil {
		t.Fatalf("mkdir sub: %v", err)
	}

	found, err := FindRepo(sub)
	if err != nil {
		t.Fatalf("FindRepo() error = %v", err)
	}
	if found != repo {
		t.Errorf("FindRepo() = %q, want %q", found, repo)
	}
}

func TestDiscoverErrorsWhenNoConfigFound(t *testing.T) {
	tmp := t.TempDir()
	// FindRepo walks to the filesystem root and would find a config in a parent
	// of the temp dir (a developer's home), so use a directory outside it.
	if found, _ := config.FindConfig(tmp); found != "" {
		base := "/tmp"
		if runtime.GOOS == "windows" {
			base = filepath.VolumeName(tmp) + `\`
		}
		dir, err := os.MkdirTemp(base, "lif-gotest-")
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = os.RemoveAll(dir) })
		tmp = dir
	}

	if _, err := FindRepo(tmp); err == nil {
		t.Fatal("FindRepo() error = nil, want error")
	}
}

func TestDiscoverFindsLegacyConfigName(t *testing.T) {
	repo := t.TempDir()
	if err := os.WriteFile(filepath.Join(repo, ".beans.yml"), []byte("beans:\n    path: .beans\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got, err := FindRepo(repo); err != nil || got != repo {
		t.Fatalf("FindRepo() = (%q, %v), want %q", got, err, repo)
	}
}
