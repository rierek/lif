package config

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/testhome"
)

// A save replaces the file instead of writing into it: the old inode keeps the
// old text, while the symlink and the file mode stay.
func TestSaveReplacesSymlinkedConfigAtomically(t *testing.T) {
	testhome.Set(t, t.TempDir())
	if err := SaveUserSettings(nil, "old-editor", "", 0); err != nil {
		t.Fatal(err)
	}
	link, err := settingsPath()
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	target, old := filepath.Join(dir, "config.yaml"), filepath.Join(dir, "old.yaml")
	for _, step := range []error{
		os.Rename(link, target),
		os.Chmod(target, 0o600),
		os.Symlink(target, link),
		os.Link(target, old),
		SaveUserSettings(nil, "new-editor", "", 0),
	} {
		if step != nil {
			t.Fatal(step)
		}
	}

	if info, err := os.Lstat(link); err != nil || info.Mode()&os.ModeSymlink == 0 {
		t.Errorf("config is no longer a symlink: %v, %v", info, err)
	}
	if info, err := os.Stat(target); err != nil {
		t.Error(err)
	} else if runtime.GOOS != "windows" && info.Mode().Perm() != 0o600 { // Windows has no file modes
		t.Errorf("target mode = %v, want 0600", info.Mode().Perm())
	}
	for path, want := range map[string]string{target: "new-editor", old: "old-editor"} {
		if data, err := os.ReadFile(path); err != nil || !strings.Contains(string(data), want) {
			t.Errorf("%s = %q, %v, want %s", filepath.Base(path), data, err, want)
		}
	}
}
