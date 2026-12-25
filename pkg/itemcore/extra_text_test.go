package itemcore

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

func putFile(t *testing.T, root, name, front, body string) string {
	t.Helper()
	path := filepath.Join(root, filepath.FromSlash(name))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("---\n"+front+"---\n"+body), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func mustGet(t *testing.T, c *Core, id string) *item.Item {
	t.Helper()
	b, err := c.Get(id)
	if err != nil {
		t.Fatalf("Get(%s): %v", id, err)
	}
	return b
}

// freshCore is a second process on the same store.
func freshCore(t *testing.T, root string) *Core {
	t.Helper()
	c := New(root, config.Default())
	c.SetWarnWriter(nil)
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	return c
}

// A save writes the extra keys it did not change as it found them, and the item
// in memory carries the etag another process reads from the file.
func TestUpdateKeepsTheTextOfUntouchedExtraKeys(t *testing.T) {
	c, root := setupTestCore(t)
	const before = "ver: 1.10\nnum: 007\nflag: yes # note\n"
	const after = "# why\nowner: 'A'   # x\nmap: {a: 1.10, b: [no]}\ntext: |\n  a\n\n  b\nempty:\nmaß: 2026-01-02\n"
	const body = "\nbody\n\n\n"
	file := putFile(t, root, "x-1--a.md", "# x-1\ntitle: A\nstatus: todo\n"+before+after, body)
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	wantEnd := func(end string) {
		t.Helper()
		got, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.HasSuffix(string(got), end) {
			t.Errorf("file is\n%s\nwant it to end in\n%s", got, end)
		}
		if held, read := mustGet(t, c, "x-1").ETag(), mustGet(t, freshCore(t, root), "x-1").ETag(); held != read {
			t.Errorf("etag %s in memory, %s from the file", held, read)
		}
	}

	b := mustGet(t, c, "x-1")
	b.Status = "in-progress"
	if err := c.Update(b, nil); err != nil {
		t.Fatal(err)
	}
	wantEnd("Z\n" + before + after + "---\n" + body)

	if err := c.Update(mustGet(t, c, "x-1"), nil, WithExtraOps(map[string]any{"num": "8", "added": "z"}, []string{"flag"})); err != nil {
		t.Fatal(err)
	}
	wantEnd("Z\nver: 1.10\nnum: \"8\"\n" + after + "added: z\n---\n" + body)

	// A value set back to the old one is a new value: the text of it is gone.
	if err := c.Update(mustGet(t, c, "x-1"), nil, WithExtraOps(map[string]any{"num": 7}, nil)); err != nil {
		t.Fatal(err)
	}
	wantEnd("Z\nver: 1.10\nnum: 7\n" + after + "added: z\n---\n" + body)
}
