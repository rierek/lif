package itemcore

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/rierek/lif/pkg/config"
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
