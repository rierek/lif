package main

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

// lifName is the file name of the lif binary: Windows only runs files with
// an executable extension, and LookPath adds it.
var lifName = "lif"

func init() {
	if runtime.GOOS == "windows" {
		lifName = "lif.exe"
	}
}

func writeExecutable(t *testing.T, path string) {
	t.Helper()
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
}

func TestLifBinaryPrefersTheOneBesideTheExecutable(t *testing.T) {
	beside, onPath := t.TempDir(), t.TempDir()
	writeExecutable(t, filepath.Join(beside, lifName))
	writeExecutable(t, filepath.Join(onPath, lifName))
	t.Setenv("PATH", onPath)

	got := lifBinary(filepath.Join(beside, "lif-serve"))

	if want := filepath.Join(beside, lifName); got != want {
		t.Errorf("lifBinary = %q, want %q", got, want)
	}
}

func TestLifBinaryFallsBackToPath(t *testing.T) {
	elsewhere, onPath := t.TempDir(), t.TempDir()
	writeExecutable(t, filepath.Join(onPath, lifName))
	t.Setenv("PATH", onPath)

	got := lifBinary(filepath.Join(elsewhere, "lif-serve"))

	if want := filepath.Join(onPath, lifName); got != want {
		t.Errorf("lifBinary = %q, want %q", got, want)
	}
}

func TestLifBinaryIsEmptyWhenThereIsNone(t *testing.T) {
	t.Setenv("PATH", t.TempDir())

	if got := lifBinary(filepath.Join(t.TempDir(), "lif-serve")); got != "" {
		t.Errorf("lifBinary = %q, want empty: a hook then fails with %q", got, "lif binary not found")
	}
}
