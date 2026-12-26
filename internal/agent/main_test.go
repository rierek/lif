package agent

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

// TestMain puts a claude that only fails first in PATH: tests that send a
// message would else start the real agent, which can cost money.
func TestMain(m *testing.M) {
	// TestFailedFirstWrite starts this binary as its fake claude and kills it,
	// so that process must not leave a directory behind.
	if os.Getenv("LIF_TEST_CLAUDE_STARTS_FILE") != "" {
		os.Exit(m.Run())
	}
	dir, err := os.MkdirTemp("", "lif-fake-claude")
	if err == nil {
		for name, script := range map[string]string{"claude": "#!/bin/sh\nexit 1\n", "claude.bat": "@exit /b 1\r\n"} {
			if err = os.WriteFile(filepath.Join(dir, name), []byte(script), 0o755); err != nil {
				break
			}
		}
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "fake claude:", err)
		os.Exit(1)
	}
	os.Setenv("PATH", dir+string(os.PathListSeparator)+os.Getenv("PATH"))
	code := m.Run()
	os.RemoveAll(dir)
	os.Exit(code)
}
