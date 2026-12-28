package itemcore

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
)

func writeServedFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

// loadServed is a Core of a server for the store folder root, and what it warned of.
func loadServed(t *testing.T, root string) (*Core, *bytes.Buffer) {
	t.Helper()
	c := New(root, config.Default())
	var warnings bytes.Buffer
	c.SetWarnWriter(&warnings)
	c.SetServed()
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	return c, &warnings
}

func TestServerLeavesOutAHugeItemFile(t *testing.T) {
	root := t.TempDir()
	const text = "---\ntitle: T\nstatus: todo\n---\n"
	writeServedFile(t, filepath.Join(root, "x-a--a.md"), text)
	huge := filepath.Join(root, "x-b--b.md")
	writeServedFile(t, huge, text)
	if err := os.Truncate(huge, maxServedFile+1); err != nil {
		t.Fatal(err)
	}

	c, warnings := loadServed(t, root)
	if items := c.All(); len(items) != 1 || items[0].ID != "x-a" {
		t.Errorf("the server holds %d items, want x-a only", len(items))
	}
	if !strings.Contains(warnings.String(), `"x-b--b.md": it is larger than 10 MiB`) {
		t.Errorf("no warning names the file: %q", warnings)
	}

	// A file that grows while the server runs is not read either.
	b, err := c.Get("x-a")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Truncate(filepath.Join(root, "x-a--a.md"), maxServedFile+1); err != nil {
		t.Fatal(err)
	}
	b.Title = "New"
	if err := c.Update(b, nil); err == nil || !strings.Contains(err.Error(), "larger than 10 MiB") {
		t.Errorf("Update() = %v, want an error that names the size", err)
	}

	if err := New(root, config.Default()).Load(); err != nil {
		t.Errorf("the command line reads it: %v", err)
	}
}
