// Package testhome points the user's home directory at a test directory.
//
// os.UserHomeDir reads $HOME on Unix and %USERPROFILE% on Windows, so a test
// that fakes only HOME still writes to the real home on Windows. These helpers
// set both, which changes nothing on Unix and isolates the test on Windows.
package testhome

import (
	"fmt"
	"os"
	"testing"
)

// Run runs a package's tests with a new, empty home directory and returns the
// exit code. Call it from TestMain, so that tests that don't set a home can't
// reach the real one:
//
//	os.Exit(testhome.Run(m))
func Run(m *testing.M) int {
	dir, err := os.MkdirTemp("", "lif-testhome-")
	if err != nil {
		fmt.Fprintln(os.Stderr, "creating the test home:", err)
		return 1
	}
	defer func() { _ = os.RemoveAll(dir) }()
	for _, key := range []string{"HOME", "USERPROFILE"} {
		if err := os.Setenv(key, dir); err != nil {
			fmt.Fprintln(os.Stderr, "setting the test home:", err)
			return 1
		}
	}
	return m.Run()
}

// Set makes os.UserHomeDir return dir until the test ends. An empty dir makes
// os.UserHomeDir fail, as an unset home does.
func Set(tb testing.TB, dir string) {
	tb.Helper()
	tb.Setenv("HOME", dir)
	tb.Setenv("USERPROFILE", dir)
}

// Unset removes the home variables until the test ends, so os.UserHomeDir
// fails.
func Unset(tb testing.TB) {
	tb.Helper()
	for _, key := range []string{"HOME", "USERPROFILE"} {
		tb.Setenv(key, "") // registers the restore; the next line is the real unset
		if err := os.Unsetenv(key); err != nil {
			tb.Fatal(err)
		}
	}
}

// Env returns the environment entries that give a child process dir as its
// home. Append them after os.Environ(); a later entry wins.
func Env(dir string) []string {
	return []string{"HOME=" + dir, "USERPROFILE=" + dir}
}
