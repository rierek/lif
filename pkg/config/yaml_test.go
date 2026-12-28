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
