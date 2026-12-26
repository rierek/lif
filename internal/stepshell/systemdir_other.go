//go:build !windows

package stepshell

// systemDir is empty: only Windows has a System32 directory.
func systemDir() string { return "" }
