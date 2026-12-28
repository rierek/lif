package config

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// 40 KB of equal keys use up the memory of a computer in the decoder.
func TestLoadRefusesWhatTakesTheDecoderForever(t *testing.T) {
	equal := "{" + strings.Repeat("a,", 100_000) + "}\n"
	var many strings.Builder
	for i := range maxYAMLKeys + 1 {
		fmt.Fprintf(&many, "k%d: 1\n", i)
	}
	for name, content := range map[string]string{
		"the file":    equal,
		"the section": "lif: " + equal,
		"the tasks":   "tasks: " + equal,
		"many keys":   many.String(),
		"a long file": "# " + strings.Repeat("x", maxYAML) + "\n",
	} {
		path := filepath.Join(t.TempDir(), ConfigFileName)
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
		if _, err := Load(path); err == nil || len(err.Error()) > 500 {
			t.Errorf("%s: %.300v, want a short error", name, err)
		}
	}
}

// A pulled config can name any prefix, and the prefix is part of a file name.
func TestLoadRefusesAPrefixThatIsAPath(t *testing.T) {
	for prefix, ok := range map[string]bool{
		"../../x-": false, "a/b-": false, `..\x-`: false, "/": false,
		"": true, "x-": true, "my.app-": true, "1 x_": true, "x--": true,
	} {
		path := filepath.Join(t.TempDir(), ConfigFileName)
		if err := os.WriteFile(path, []byte("lif:\n  prefix: '"+prefix+"'\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		_, err := Load(path)
		if ok && err != nil {
			t.Errorf("%q: %v", prefix, err)
		}
		if !ok && (err == nil || !strings.Contains(err.Error(), path+": lif.prefix: ") || !strings.Contains(err.Error(), fmt.Sprintf("%q", prefix))) {
			t.Errorf("%q: %v, want an error that names the file, the key and the value", prefix, err)
		}
	}
}

func TestLoadReadsNoDevice(t *testing.T) {
	if _, err := os.Stat("/dev/zero"); err != nil {
		t.Skip("no /dev/zero here")
	}
	path := filepath.Join(t.TempDir(), ConfigFileName)
	if err := os.Symlink("/dev/zero", path); err != nil {
		t.Fatal(err)
	}
	if _, err := Load(path); err == nil || !strings.Contains(err.Error(), path) {
		t.Errorf("Load = %v, want an error that names the file", err)
	}
	if _, err := ResolveSectionKey(path); err == nil {
		t.Error("ResolveSectionKey read the device")
	}
}
