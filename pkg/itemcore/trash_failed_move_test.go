package itemcore

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

const trFile = "tp-aaaa--target.md"

// refuseMoves makes every move whose source is one of from fail, as an open
// file does on Windows. meanwhile, when not nil, runs before each refusal: what
// another process does at that moment. The returned func ends it.
func refuseMoves(t *testing.T, meanwhile func(from string), from ...string) (allow func()) {
	t.Helper()
	real := osRename
	allow = func() { osRename = real }
	t.Cleanup(allow)
	osRename = func(oldPath, newPath string) error {
		if slices.Contains(from, oldPath) {
			if meanwhile != nil {
				meanwhile(oldPath)
			}
			return &os.LinkError{Op: "rename", Old: oldPath, New: newPath, Err: errors.New("in use by another process")}
		}
		return real(oldPath, newPath)
	}
	return allow
}

// restarted is a new Core on the store of c, as after a restart.
func restarted(t *testing.T, c *Core) *Core {
	t.Helper()
	again := New(c.Root(), c.Config())
	again.SetWarnWriter(nil)
	if err := again.Load(); err != nil {
		t.Fatal(err)
	}
	return again
}

func wantOnDisk(t *testing.T, want map[string]string) {
	t.Helper()
	for path, content := range want {
		if got, err := os.ReadFile(path); err != nil || string(got) != content {
			t.Errorf("%s = %q, %v; want %q", path, got, err, content)
		}
	}
}

func wantNone(t *testing.T, paths ...string) {
	t.Helper()
	for _, path := range paths {
		if _, err := os.Lstat(path); !os.IsNotExist(err) {
			t.Errorf("%s: %v, want nothing there", path, err)
		}
	}
}

// wantSafeError checks a message that reaches the clients of the server.
func wantSafeError(t *testing.T, c *Core, err error, parts ...string) {
	t.Helper()
	if err == nil {
		t.Fatal("no error")
	}
	for _, part := range parts {
		if !strings.Contains(err.Error(), part) {
			t.Errorf("error %q does not say %q", err, part)
		}
	}
	if strings.Contains(err.Error(), filepath.Dir(c.Root())) {
		t.Errorf("error %q carries a path of the server", err)
	}
}

// wantRestorable restores the target in c and checks that all of it is back.
func wantRestorable(t *testing.T, c *Core) {
	t.Helper()
	_, lost, err := c.Restore("tp-aaaa")
	if err != nil || len(lost) != 0 {
		t.Fatalf("Restore() lost %v, err %v", lost, err)
	}
	wantOnDisk(t, map[string]string{
		filepath.Join(c.Root(), trFile):                                 trItem,
		filepath.Join(c.Root(), AttachmentsDir, "tp-aaaa", "DESIGN.md"): "# Design\n",
	})
	wantNone(t, trashPath(c, "tp-aaaa"))
	if waiter, err := c.Get("tp-dddd"); err != nil || !slices.Equal(waiter.BlockedBy, []string{"tp-aaaa"}) {
		t.Errorf("waiter = %+v, %v; want its link", waiter, err)
	}
}

func TestDelete_refusedAttachmentsLeaveTheItemInPlace(t *testing.T) {
	c := newTrashCore(t)
	attachments := filepath.Join(c.Root(), AttachmentsDir, "tp-aaaa")
	allow := refuseMoves(t, nil, attachments)

	err := c.Delete("tp-aaaa", nil)

	wantSafeError(t, c, err, "moving attachments to the trash")
	var partial *PartialWriteError
	if errors.As(err, &partial) {
		t.Errorf("error = %v, but nothing was written", err)
	}
	wantOnDisk(t, map[string]string{
		filepath.Join(c.Root(), trFile):         trItem,
		filepath.Join(attachments, "DESIGN.md"): "# Design\n",
	})
	wantNone(t, trashPath(c, "tp-aaaa"))
	if _, err := c.Get("tp-aaaa"); err != nil {
		t.Errorf("Get() = %v, want the item", err)
	}
	allow()
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Errorf("second Delete() = %v", err)
	}
}

// The attachments cannot move and the item file cannot go back: the trash then
// holds the only copy, which stays there and can be restored after a restart.
func TestDelete_keepsTheTrashedFileWhenItCannotGoBack(t *testing.T) {
	const other = "---\n# tp-aaaa\ntitle: Other\nstatus: todo\ntype: epic\n---\n"
	for name, tc := range map[string]struct {
		blockWayBack bool
		takeOldName  func(path string) error
		oldName      string // the file another process put there
	}{
		"the file is in use":           {blockWayBack: true},
		"a folder took the old name":   {takeOldName: func(path string) error { return os.Mkdir(path, 0o755) }},
		"a new file took the old name": {takeOldName: func(path string) error { return os.WriteFile(path, []byte(other), 0o644) }, oldName: other},
	} {
		t.Run(name, func(t *testing.T) {
			c := newTrashCore(t)
			events, unsubscribe := c.Subscribe()
			defer unsubscribe()
			file, trashed := filepath.Join(c.Root(), trFile), trashPath(c, "tp-aaaa", trFile)
			refused := []string{filepath.Join(c.Root(), AttachmentsDir, "tp-aaaa")}
			if tc.blockWayBack {
				refused = append(refused, trashed)
			}
			allow := refuseMoves(t, func(from string) {
				if tc.takeOldName != nil && from == refused[0] {
					if err := tc.takeOldName(file); err != nil {
						t.Error(err)
					}
				}
			}, refused...)

			err := c.Delete("tp-aaaa", nil)

			wantSafeError(t, c, err, "moving attachments to the trash", "lif trash restore tp-aaaa")
			var partial *PartialWriteError
			if !errors.As(err, &partial) {
				t.Errorf("error = %v, want a PartialWriteError: the item has left the store", err)
			}
			wantOnDisk(t, map[string]string{trashed: trItem})
			if tc.oldName != "" {
				wantOnDisk(t, map[string]string{file: tc.oldName})
			}
			if _, err := c.Get("tp-aaaa"); !errors.Is(err, ErrNotFound) {
				t.Errorf("Get() = %v, want ErrNotFound", err)
			}
			if !sawEvent(events, EventDeleted, "tp-aaaa") {
				t.Error("no DELETED event")
			}

			allow()
			if tc.takeOldName != nil {
				if err := os.Remove(file); err != nil {
					t.Fatal(err)
				}
			}
			wantRestorable(t, restarted(t, c))
		})
	}
}

// A refused move of a restore leaves the item in the trash, whatever cannot go
// back, and a later restore finds all of it.
func TestRestore_refusedMovesKeepTheItemInTheTrash(t *testing.T) {
	const item, attachments = "item", "attachments"
	for name, tc := range map[string]struct {
		refused      string
		blockWayBack bool
		says         []string
		attachmentIn string // where the attachments are after it
	}{
		"attachments":                   {attachments, false, []string{"moving attachments out of the trash"}, "trash"},
		"attachments, way back blocked": {attachments, true, []string{"moving attachments out of the trash"}, "trash"},
		"item":                          {item, false, []string{"moving item out of the trash"}, "trash"},
		"item, way back blocked":        {item, true, []string{"moving item out of the trash", "tp-aaaa is still in the trash", "attachments are in the store"}, "store"},
	} {
		t.Run(name, func(t *testing.T) {
			c := newTrashCore(t)
			if err := c.Delete("tp-aaaa", nil); err != nil {
				t.Fatal(err)
			}
			in := map[string]map[string]string{
				"trash": {item: trashPath(c, "tp-aaaa", trFile), attachments: trashPath(c, "tp-aaaa", trashAttachments)},
				"store": {item: filepath.Join(c.Root(), trFile), attachments: filepath.Join(c.Root(), AttachmentsDir, "tp-aaaa")},
			}
			refused := []string{in["trash"][tc.refused]}
			if tc.blockWayBack {
				refused = append(refused, in["store"][item], in["store"][attachments])
			}
			allow := refuseMoves(t, nil, refused...)

			_, _, err := c.Restore("tp-aaaa")

			wantSafeError(t, c, err, tc.says...)
			wantOnDisk(t, map[string]string{
				in["trash"][item]: trItem,
				filepath.Join(in[tc.attachmentIn][attachments], "DESIGN.md"): "# Design\n",
			})
			wantNone(t, in["store"][item])
			allow()
			wantRestorable(t, restarted(t, c))
		})
	}
}

// A trashed file that cannot be read is refused before anything moves.
func TestRestore_refusesAnUnreadableFileBeforeAnyMove(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	const conflict = "---\n<<<<<<< HEAD\ntitle: A\n=======\ntitle: B\n>>>>>>> x\n---\n"
	trashed := trashPath(c, "tp-aaaa", trFile)
	if err := os.WriteFile(trashed, []byte(conflict), 0o644); err != nil {
		t.Fatal(err)
	}
	refuseMoves(t, nil, filepath.Join(c.Root(), trFile)) // no way back

	_, _, err := c.Restore("tp-aaaa")

	wantSafeError(t, c, err, "loading restored item")
	wantOnDisk(t, map[string]string{
		trashed: conflict,
		trashPath(c, "tp-aaaa", trashAttachments, "DESIGN.md"): "# Design\n",
	})
	wantNone(t, filepath.Join(c.Root(), trFile))
}

// The store lost its whole attachments folder since the delete.
func TestRestore_createsTheAttachmentsFolder(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	if err := os.RemoveAll(filepath.Join(c.Root(), AttachmentsDir)); err != nil {
		t.Fatal(err)
	}
	wantRestorable(t, c)
}

// Another process creates a file of the old name while the attachments move:
// that file stays, and the restore says so and leaves the item in the trash.
func TestRestore_neverReplacesAFileThatAppearsMeanwhile(t *testing.T) {
	c := newTrashCore(t)
	if err := c.Delete("tp-aaaa", nil); err != nil {
		t.Fatal(err)
	}
	const other = "---\n# tp-aaaa\ntitle: Other\nstatus: todo\ntype: epic\n---\n"
	file, trashed := filepath.Join(c.Root(), trFile), trashPath(c, "tp-aaaa", trashAttachments)
	real := osRename
	t.Cleanup(func() { osRename = real })
	osRename = func(from, to string) error {
		if from == trashed {
			if err := os.WriteFile(file, []byte(other), 0o644); err != nil {
				t.Error(err)
			}
		}
		return real(from, to)
	}

	_, _, err := c.Restore("tp-aaaa")

	wantSafeError(t, c, err, trFile+" is in use")
	if !errors.Is(err, ErrRestoreConflict) {
		t.Errorf("error = %v, want a restore conflict", err)
	}
	wantOnDisk(t, map[string]string{
		file:                                other,
		trashPath(c, "tp-aaaa", trFile):     trItem,
		filepath.Join(trashed, "DESIGN.md"): "# Design\n",
	})
	osRename = real
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	wantRestorable(t, restarted(t, c))
}
