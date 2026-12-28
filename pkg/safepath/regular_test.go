package safepath

import (
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/iotest"
)

func TestReadRegular(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "file")
	if err := os.WriteFile(file, []byte("12345"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got, err := ReadRegular(file, 5); err != nil || string(got) != "12345" {
		t.Errorf("a file of the most bytes: %q, %v", got, err)
	}
	if _, err := ReadRegular(file, 4); err == nil {
		t.Error("a file that is too large was read")
	}
	if _, err := ReadRegular(dir, 5); err == nil {
		t.Error("a folder was read")
	}
	if _, err := ReadRegular(filepath.Join(dir, "none"), 5); !os.IsNotExist(err) {
		t.Errorf("a missing file: %v", err)
	}

	link := filepath.Join(dir, "link")
	if err := os.Symlink(file, link); err != nil {
		t.Skipf("no links here: %v", err)
	}
	if got, err := ReadRegular(link, 5); err != nil || string(got) != "12345" {
		t.Errorf("a link to a file: %q, %v", got, err)
	}
	if _, err := os.Stat("/dev/zero"); err != nil {
		return
	}
	device := filepath.Join(dir, "device")
	if err := os.Symlink("/dev/zero", device); err != nil {
		t.Fatal(err)
	}
	if _, err := ReadRegular(device, 5); err == nil {
		t.Error("a device was read")
	}
}

// The size that a file reports is no limit.
func TestReadRegularStopsAtTheLimit(t *testing.T) {
	const file = "/proc/self/maps" // reports 0 bytes, and has some thousand
	if info, err := os.Stat(file); err != nil || info.Size() != 0 {
		t.Skip("no such file here")
	}
	if _, err := ReadRegular(file, 100); err == nil {
		t.Error("read over the limit")
	}
	if got, err := ReadRegular(file, 1<<20); err != nil || len(got) < 100 {
		t.Errorf("%d bytes, %v, want the content", len(got), err)
	}
}

func TestLimitReader(t *testing.T) {
	for max, ok := range map[int64]bool{4: false, 5: true, 6: true} {
		got, err := io.ReadAll(LimitReader(iotest.OneByteReader(strings.NewReader("12345")), max))
		if (err == nil) != ok || ok && string(got) != "12345" {
			t.Errorf("at most %d bytes: %q, %v", max, got, err)
		}
	}
}
