package itemcore

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// twoProcesses is a store in which xxxx-1 waits for yyyy-1, opened by two Cores
// without watchers: other writes after c has read, as another lif process does.
func twoProcesses(t *testing.T) (c, other *Core, dir string) {
	t.Helper()
	other, dir = setupTestCore(t)
	createTestItem(t, other, "yyyy-1", "Why", "todo")
	x := createTestItem(t, other, "xxxx-1", "Ex", "todo")
	x.BlockedBy = []string{"yyyy-1"}
	if err := other.Update(x, nil); err != nil {
		t.Fatal(err)
	}
	c = New(dir, other.Config())
	c.SetWarnWriter(nil)
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	return c, other, dir
}

// onlyFile is the content of the one file of item id.
func onlyFile(t *testing.T, dir, id string) (name, content string) {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(dir, id+"--*.md"))
	if err != nil || len(files) != 1 {
		t.Fatalf("files of %s = %v, %v; want one", id, files, err)
	}
	data, err := os.ReadFile(files[0])
	if err != nil {
		t.Fatal(err)
	}
	return filepath.Base(files[0]), string(data)
}

func TestLinkRemovalWritesTheLinkingItemsCurrentFile(t *testing.T) {
	remove := map[string]func(c *Core) error{
		"delete":        func(c *Core) error { return c.Delete("yyyy-1", nil) },
		"RemoveLinksTo": func(c *Core) error { _, err := c.RemoveLinksTo("yyyy-1"); return err },
		"RemoveBlockingEdges": func(c *Core) error {
			return c.RemoveBlockingEdges([]BlockingEdge{{Blocker: "yyyy-1", Waiting: "xxxx-1"}})
		},
	}
	for how, run := range remove {
		t.Run(how+" after another process renamed it", func(t *testing.T) {
			c, other, dir := twoProcesses(t)
			plan, err := other.PlanRenameSlug("xxxx-1", ptr("renamed"), false)
			if err != nil {
				t.Fatal(err)
			}
			if err := other.ApplyRename(plan); err != nil {
				t.Fatal(err)
			}
			if err := run(c); err != nil {
				t.Fatal(err)
			}
			name, content := onlyFile(t, dir, "xxxx-1")
			if name != "xxxx-1--renamed.md" || strings.Contains(content, "yyyy-1") {
				t.Errorf("%s:\n%s", name, content)
			}
		})
		t.Run(how+" after another process tagged it", func(t *testing.T) {
			c, other, dir := twoProcesses(t)
			x, err := other.Get("xxxx-1")
			if err != nil {
				t.Fatal(err)
			}
			x.Tags = []string{"added"}
			if err := other.Update(x, nil); err != nil {
				t.Fatal(err)
			}
			if err := run(c); err != nil {
				t.Fatal(err)
			}
			if _, content := onlyFile(t, dir, "xxxx-1"); !strings.Contains(content, "added") || strings.Contains(content, "yyyy-1") {
				t.Errorf("tag lost or link kept:\n%s", content)
			}
		})
	}
}

func TestRestorePutsBackTheLinksTheFilesHeld(t *testing.T) {
	for name, tc := range map[string]struct {
		blockedBy, blocking []string
	}{
		"another process removed the link":     {},
		"another process turned the link over": {blocking: []string{"yyyy-1"}},
	} {
		t.Run(name, func(t *testing.T) {
			c, other, dir := twoProcesses(t)
			x, err := other.Get("xxxx-1")
			if err != nil {
				t.Fatal(err)
			}
			x.BlockedBy, x.Blocking = tc.blockedBy, tc.blocking
			if err := other.Update(x, nil); err != nil {
				t.Fatal(err)
			}
			if err := c.Delete("yyyy-1", nil); err != nil {
				t.Fatal(err)
			}
			if _, _, err := c.Restore("yyyy-1"); err != nil {
				t.Fatal(err)
			}
			got, err := c.Get("xxxx-1")
			if err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(got.BlockedBy, tc.blockedBy) || !slices.Equal(got.Blocking, tc.blocking) {
				t.Errorf("blocked_by = %v, blocking = %v; want %v, %v", got.BlockedBy, got.Blocking, tc.blockedBy, tc.blocking)
			}
			onlyFile(t, dir, "xxxx-1")
		})
	}
}

// The item has left the store by then: a retry finds nothing.
func TestDeleteThatCannotRemoveALinkIsAPartialWrite(t *testing.T) {
	c, _, dir := twoProcesses(t)
	name, _ := onlyFile(t, dir, "xxxx-1")
	file := filepath.Join(dir, name)
	if err := os.Chmod(file, 0o444); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(file, 0o644) })
	if f, err := os.OpenFile(file, os.O_WRONLY, 0); err == nil {
		f.Close()
		t.Skip("the file stays writable here (running as root?)")
	}
	err := c.Delete("yyyy-1", nil)
	var partial *PartialWriteError
	if !errors.As(err, &partial) {
		t.Errorf("error = %v, want a PartialWriteError", err)
	}
	// The link stayed in its file, so a restore has nothing to report as lost.
	if _, lost, err := c.Restore("yyyy-1"); err != nil || len(lost) != 0 {
		t.Errorf("restore: lost %+v, %v", lost, err)
	}
}
