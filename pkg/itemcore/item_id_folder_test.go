package itemcore

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

// The ID of an item is what its file name says, and a pull can bring any name.
func TestAnItemIDLeadsToNoOtherFolder(t *testing.T) {
	const text = "---\ntitle: T\nstatus: todo\n---\n"
	ids := []string{".", "..", "..."}
	if filepath.Separator == '/' {
		ids = append(ids, `..\..`)
	}
	for _, id := range ids {
		for name, change := range map[string]func(*Core) error{
			"delete":  func(c *Core) error { return c.Delete(id) },
			"archive": func(c *Core) error { return c.Archive(id) },
			"rename": func(c *Core) error {
				plan, err := c.PlanRenameID(id, "x-new")
				if err != nil {
					return err
				}
				return c.ApplyRename(plan)
			},
		} {
			root := filepath.Join(t.TempDir(), ".lif")
			kept := filepath.Join(root, AttachmentsDir, "x-a", "kept")
			writeServedFile(t, kept, "kept")
			writeServedFile(t, filepath.Join(root, "x-a--a.md"), text)
			own := filepath.Join(root, id+"--o.md")
			if err := os.WriteFile(own, []byte(text), 0o644); err != nil {
				t.Skipf("no file of this name here: %v", err)
			}
			c := New(root, config.Default())
			if err := c.Load(); err != nil {
				t.Fatal(err)
			}
			if names, err := c.AttachmentNames(id); err != nil || len(names) != 0 {
				t.Errorf("%q: attachments %v, %v, want none", id, names, err)
			}
			if err := change(c); err != nil {
				t.Errorf("%s %q: %v", name, id, err)
			}
			if _, err := os.Stat(own); err == nil {
				t.Errorf("%s %q left its file", name, id)
			}
			for _, path := range []string{kept, filepath.Join(root, "x-a--a.md")} {
				if _, err := os.Stat(path); err != nil {
					t.Errorf("%s %q: %v", name, id, err)
				}
			}
		}
	}
}

func TestRenameRefusesAnIDThatIsAPath(t *testing.T) {
	root := t.TempDir()
	writeServedFile(t, filepath.Join(root, "x-a--a.md"), "---\ntitle: T\nstatus: todo\n---\n")
	c := New(root, config.DefaultWithPrefix("x-"))
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{".", "..", "../../x", "x-../y", `x-..\y`} {
		if _, err := c.PlanRenameID("x-a", id); err == nil {
			t.Errorf("a plan to rename x-a to %q", id)
		}
	}
	if plan := c.PlanRebrandWithRefusals("../../x-"); len(plan.Changes) != 0 || len(plan.Refusals) == 0 {
		t.Errorf("a plan for a prefix that is a path: %+v", plan)
	}
}

func TestCreateAndRenameStayInTheStore(t *testing.T) {
	top := t.TempDir()
	root := filepath.Join(top, "project", ".lif")
	writeServedFile(t, filepath.Join(root, "x-a--a.md"), "---\ntitle: T\nstatus: todo\n---\n")
	c := New(root, config.DefaultWithPrefix("../../x-"))
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	if err := c.Create(&item.Item{Title: "T", Status: "todo"}); err == nil {
		t.Error("an item with a prefix that is a path")
	}
	for _, id := range []string{"..", "../y", `x\y`} {
		if err := c.Create(&item.Item{ID: id, Title: "T", Status: "todo"}); err == nil {
			t.Errorf("an item %q", id)
		}
	}
	for _, slug := range []string{"../../y", `..\y`} {
		if _, err := c.PlanRenameSlug("x-a", &slug, false); err == nil {
			t.Errorf("a plan for the slug %q", slug)
		}
	}
	var files []string
	_ = filepath.WalkDir(top, func(path string, d os.DirEntry, _ error) error {
		if !d.IsDir() {
			files = append(files, d.Name())
		}
		return nil
	})
	if len(files) != 1 || len(c.All()) != 1 {
		t.Errorf("files %v and %d items, want x-a--a.md only", files, len(c.All()))
	}
}

func TestDeleteRemovesNothingBehindALink(t *testing.T) {
	const text = "---\ntitle: T\nstatus: todo\n---\n"
	top := t.TempDir()
	kept := filepath.Join(top, "home", "Documents", "kept")
	writeServedFile(t, kept, "kept")
	load := func(project string) (*Core, string) {
		root := filepath.Join(top, project, ".lif")
		writeServedFile(t, filepath.Join(root, "Documents--d.md"), text)
		c := New(root, config.Default())
		if err := c.Load(); err != nil {
			t.Fatal(err)
		}
		return c, root
	}

	c, root := load("linked-attachments")
	link(t, "../../home", filepath.Join(root, AttachmentsDir))
	if err := c.Delete("Documents"); err == nil || !strings.Contains(err.Error(), "attachments in the store folder is a link") {
		t.Errorf("Delete = %v, want an error that names the link", err)
	}
	if _, err := os.Stat(filepath.Join(root, "Documents--d.md")); err != nil {
		t.Errorf("a refused delete removed the item: %v", err)
	}

	c, root = load("linked-item-folder")
	if err := os.Mkdir(filepath.Join(root, AttachmentsDir), 0o755); err != nil {
		t.Fatal(err)
	}
	own := filepath.Join(root, AttachmentsDir, "Documents")
	link(t, filepath.Dir(kept), own)
	if err := c.Delete("Documents"); err != nil {
		t.Error(err)
	}
	if _, err := os.Lstat(own); err == nil {
		t.Error("the link of the item is still there")
	}
	if _, err := os.Stat(kept); err != nil {
		t.Error(err)
	}
}
