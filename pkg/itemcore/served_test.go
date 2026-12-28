package itemcore

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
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

func link(t *testing.T, target, name string) {
	t.Helper()
	if err := os.Symlink(target, name); err != nil {
		t.Skipf("no links here: %v", err)
	}
}

// A pull can bring links, and an item file can be one.
func TestServerFollowsNoLinkOutOfTheStore(t *testing.T) {
	const text = "---\ntitle: Private\nstatus: todo\n---\n"
	top := t.TempDir()
	root, outside := filepath.Join(top, "project", ".lif"), filepath.Join(top, "outside")
	secret := filepath.Join(outside, "x-s--s.md")
	writeServedFile(t, secret, text)
	writeServedFile(t, filepath.Join(outside, "x-a", "kept"), "kept")
	for _, name := range []string{"x-a--a.md", "x-b--b.md", "x-in--in.md"} {
		writeServedFile(t, filepath.Join(root, name), "---\ntitle: T\nstatus: todo\n---\n")
	}
	link(t, "../../outside/x-s--s.md", filepath.Join(root, "x-c--c.md"))
	link(t, secret, filepath.Join(root, "x-d--d.md"))
	link(t, "x-in--in.md", filepath.Join(root, "x-e--e.md"))
	link(t, outside, filepath.Join(root, ArchiveDir))
	link(t, outside, filepath.Join(root, AttachmentsDir))

	c, warnings := loadServed(t, root)
	for id, want := range map[string]bool{"x-a": true, "x-c": false, "x-d": false, "x-e": true} {
		if _, err := c.Get(id); (err == nil) != want {
			t.Errorf("Get(%s) = %v, want found = %v", id, err, want)
		}
		if name := id + "--" + id[2:] + ".md"; strings.Contains(warnings.String(), name) == want {
			t.Errorf("%s: warnings = %q", name, warnings)
		}
	}
	if err := c.Archive("x-a"); err == nil {
		t.Error("Archive moved an item out of the store")
	}
	if err := c.Delete("x-a"); err == nil {
		t.Error("Delete removed attachments out of the store")
	}

	// A file can become a link while the server runs.
	b, err := c.Get("x-b")
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(root, "x-b--b.md")
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	link(t, secret, file)
	b.Title = "New"
	if err := c.Update(b, nil); err == nil {
		t.Error("Update wrote through a link out of the store")
	}
	if err := c.saveToDisk(b); err == nil {
		t.Error("saveToDisk wrote through a link out of the store")
	}
	if got, err := os.ReadFile(secret); err != nil || string(got) != text {
		t.Errorf("the file outside is now %q, %v", got, err)
	}
	if entries, err := os.ReadDir(outside); err != nil || len(entries) != 2 {
		t.Errorf("the folder outside holds %d entries, %v, want 2", len(entries), err)
	}
	if _, err := os.Stat(filepath.Join(outside, "x-a", "kept")); err != nil {
		t.Error(err)
	}

	// The command line is started by the person himself, and goes on as before.
	cli := New(root, config.Default())
	if err := cli.Load(); err != nil {
		t.Fatal(err)
	}
	if got, err := cli.Get("x-c"); err != nil || got.Title != "Private" {
		t.Errorf("the command line does not read x-c: %v", err)
	}
}

// The store folder of a worktree comes from its branch.
func TestServerFollowsNoLinkedStoreOfAWorktree(t *testing.T) {
	top := t.TempDir()
	root, wt, outside := filepath.Join(top, "project", ".lif"), filepath.Join(top, "wt"), filepath.Join(top, "outside")
	writeServedFile(t, filepath.Join(root, "x-a--a.md"), "---\ntitle: T\nstatus: todo\n---\n")
	writeServedFile(t, filepath.Join(outside, "x-s--s.md"), "---\ntitle: Private\nstatus: todo\n---\n")
	if err := os.Mkdir(wt, 0o755); err != nil {
		t.Fatal(err)
	}
	link(t, outside, filepath.Join(wt, ".lif"))
	c, _ := loadServed(t, root)
	if err := c.WatchWorktreeItems(wt); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.UnwatchWorktreeItems(wt) })
	if _, err := c.Get("x-s"); err == nil {
		t.Error("the server shows an item of the folder outside")
	}
	b, err := c.Get("x-a")
	if err != nil {
		t.Fatal(err)
	}
	if err := c.saveToWorktree(b, wt); err == nil {
		t.Error("the server wrote into the folder outside")
	}
}

// The owner can keep the store elsewhere, behind a link that he made.
func TestServerWorksInALinkedStoreFolder(t *testing.T) {
	top := t.TempDir()
	stores, project := filepath.Join(top, "stores"), filepath.Join(top, "project")
	writeServedFile(t, filepath.Join(stores, "p", ".lif", "x-a--a.md"), "---\ntitle: T\nstatus: todo\n---\n")
	if err := os.Mkdir(project, 0o755); err != nil {
		t.Fatal(err)
	}
	link(t, filepath.Join(stores, "p", ".lif"), filepath.Join(project, ".lif"))
	c, _ := loadServed(t, filepath.Join(project, ".lif"))
	b := &item.Item{ID: "x-b", Title: "New", Status: "todo"}
	if err := c.Create(b); err != nil {
		t.Errorf("no new item in a linked store folder: %v", err)
	}

	link(t, stores, filepath.Join(top, "below"))
	c, _ = loadServed(t, filepath.Join(top, "below", "p", ".lif"))
	if b, err := c.Get("x-a"); err != nil {
		t.Errorf("no item in a store below a link: %v", err)
	} else if err := c.Update(b, nil); err != nil {
		t.Errorf("no write in a store below a link: %v", err)
	}
}

// A pulled link can lead to a device that never ends, or to a pipe.
func TestLoadReadsNoDevice(t *testing.T) {
	if _, err := os.Stat("/dev/zero"); err != nil {
		t.Skip("no /dev/zero here")
	}
	root := t.TempDir()
	writeServedFile(t, filepath.Join(root, "x-a--a.md"), "---\ntitle: T\nstatus: todo\n---\n")
	c := New(root, config.Default())
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	b, err := c.Get("x-a")
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(root, "x-a--a.md")
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	link(t, "/dev/zero", file)
	b.Title = "New"
	if err := c.Update(b, nil); err == nil {
		t.Error("Update read the device")
	}
	if err := New(root, config.Default()).Load(); err == nil || !strings.Contains(err.Error(), "x-a--a.md") || !strings.Contains(err.Error(), "no regular file") {
		t.Errorf("Load = %v, want an error that names the file and the reason", err)
	}
	if c, _ := loadServed(t, root); len(c.All()) != 0 {
		t.Error("the server holds the device")
	}
}
