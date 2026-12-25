package commands

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Only the server starts without a file it cannot read: a command fails and
// names the file.
func TestCommandsFailOnAnUnreadableFile(t *testing.T) {
	store := filepath.Join(t.TempDir(), ".lif")
	if err := os.MkdirAll(store, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(store, "x-1--bad.md"), []byte("---\ntitle: [\n---\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, command := range []string{"list", "check"} {
		_, stderr, err := runRootWithArgs(t, "--lif-path", store, command)
		if err == nil || !strings.Contains(stderr, "loading items: loading ") || !strings.Contains(stderr, "x-1--bad.md") {
			t.Errorf("lif %s = %v, %q, want a load error that names the file", command, err, stderr)
		}
	}
}
