package itemcore

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
)

func writeItemFile(t *testing.T, path, title string) {
	t.Helper()
	if err := os.WriteFile(path, []byte("---\ntitle: "+title+"\nstatus: todo\n---\n"), 0644); err != nil {
		t.Fatal(err)
	}
}

func conflictFile(t *testing.T, path string) {
	t.Helper()
	content := "---\ntitle: A\n<<<<<<< HEAD\nstatus: todo\n=======\nstatus: completed\n>>>>>>> other\n---\n"
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
}

// threeItemStore returns a loaded store and the file of its item tp-aaaa.
func threeItemStore(t *testing.T) (*Core, string) {
	t.Helper()
	root := filepath.Join(t.TempDir(), ".lif")
	if err := os.MkdirAll(root, 0755); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"tp-aaaa", "tp-bbbb", "tp-cccc"} {
		writeItemFile(t, filepath.Join(root, id+"--a.md"), "old")
	}
	c := New(root, config.Default())
	c.SetWarnWriter(nil)
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	return c, filepath.Join(root, "tp-aaaa--a.md")
}

func wantStore(t *testing.T, c *Core, title string) {
	t.Helper()
	if n := len(c.All()); n != 3 {
		t.Fatalf("store holds %d items, want 3", n)
	}
	b, err := c.Get("tp-aaaa")
	if err != nil || b.Title != title {
		t.Fatalf("tp-aaaa = %+v, %v, want title %q", b, err, title)
	}
}

func TestReloadKeepsStoreWhenAFileIsUnreadable(t *testing.T) {
	c, file := threeItemStore(t)
	conflictFile(t, file)

	if err := c.ReloadItem("tp-aaaa"); err == nil || !strings.Contains(err.Error(), file) {
		t.Errorf("ReloadItem() = %v, want an error naming %s", err, file)
	}
	wantStore(t, c, "old")
	// A whole reload fails too, and keeps what was there.
	if err := c.Load(); err == nil {
		t.Error("Load() = nil, want an error")
	}
	wantStore(t, c, "old")
}
