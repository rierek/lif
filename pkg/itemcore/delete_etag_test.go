package itemcore

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

const (
	delTarget = "---\n# tp-aaaa\ntitle: Target\nstatus: todo\ntype: task\n---\nBody.\n"
	delLinker = "---\n# tp-bbbb\ntitle: Linker\nstatus: todo\ntype: task\nblocking:\n    - tp-aaaa\n---\n"
)

func newDeleteCore(t *testing.T) *Core {
	t.Helper()
	c := newTestCore(t, "tp-", map[string]string{
		"tp-aaaa--target.md": delTarget,
		"tp-bbbb--linker.md": delLinker,
	})
	writeAttachment(t, c, "tp-aaaa", "DESIGN.md", "# Design\n")
	return c
}

// A stale etag fails before any file changes: item, attachment and the
// linking item stay as they were.
func TestDelete_staleETagChangesNoFile(t *testing.T) {
	c := newDeleteCore(t)
	linkerPath := filepath.Join(c.Root(), "tp-bbbb--linker.md")
	before, err := os.ReadFile(linkerPath)
	if err != nil {
		t.Fatal(err)
	}

	stale := "not-the-etag"
	err = c.Delete("tp-aaaa", &stale)
	var mismatch *ETagMismatchError
	if !errors.As(err, &mismatch) {
		t.Fatalf("Delete with stale etag = %v, want ETagMismatchError", err)
	}
	for _, p := range []string{
		filepath.Join(c.Root(), "tp-aaaa--target.md"),
		filepath.Join(c.Root(), AttachmentsDir, "tp-aaaa", "DESIGN.md"),
	} {
		if _, err := os.Stat(p); err != nil {
			t.Errorf("%s changed by a refused delete: %v", p, err)
		}
	}
	after, _ := os.ReadFile(linkerPath)
	if string(after) != string(before) {
		t.Errorf("linking item rewritten by a refused delete:\n%s", after)
	}
	if _, err := c.Get("tp-aaaa"); err != nil {
		t.Errorf("item gone from memory after a refused delete: %v", err)
	}
}

// An edit from another process after the caller read the item makes the
// etag stale although the in-memory copy still matches.
func TestDelete_etagOfChangedFileIsStale(t *testing.T) {
	c := newDeleteCore(t)
	b, err := c.Get("tp-aaaa")
	if err != nil {
		t.Fatal(err)
	}
	etag := b.ETag()
	path := filepath.Join(c.Root(), "tp-aaaa--target.md")
	if err := os.WriteFile(path, []byte(delTarget+"edited elsewhere\n"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := c.Delete("tp-aaaa", &etag); err == nil {
		t.Fatal("Delete succeeded with the etag of the file before another process changed it")
	}
	if _, err := os.Stat(path); err != nil {
		t.Errorf("file removed by a refused delete: %v", err)
	}
}

// With the right etag the delete goes through and removes the links.
func TestDelete_matchingETagRemovesItemAndLinks(t *testing.T) {
	c := newDeleteCore(t)
	b, err := c.Get("tp-aaaa")
	if err != nil {
		t.Fatal(err)
	}
	etag := b.ETag()
	if err := c.Delete("tp-aaaa", &etag); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	linker, err := c.Get("tp-bbbb")
	if err != nil {
		t.Fatal(err)
	}
	if len(linker.Blocking) != 0 {
		t.Errorf("linker still blocks %v", linker.Blocking)
	}
	if _, err := os.Stat(filepath.Join(c.Root(), "tp-aaaa--target.md")); !os.IsNotExist(err) {
		t.Errorf("item file survived: %v", err)
	}
}
