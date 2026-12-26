package stepshell

import "golang.org/x/sys/windows"

// systemDir is the System32 directory. It comes from Windows itself, not from
// SystemRoot, which a caller can clear.
func systemDir() string {
	d, _ := windows.GetSystemDirectory()
	return d
}
