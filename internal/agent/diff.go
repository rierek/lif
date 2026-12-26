package agent

import (
	"strings"

	udiff "github.com/aymanbagabas/go-udiff"
)

// computeUnifiedDiff produces a unified diff between oldContent and newContent.
// filePath is used as the label in the diff header. Returns an empty string if
// the contents are identical, either side is binary, or on error.
func computeUnifiedDiff(oldContent, newContent, filePath string) string {
	// diff -u prints no hunks for binary files.
	if strings.ContainsRune(oldContent, 0) || strings.ContainsRune(newContent, 0) {
		return ""
	}
	edits := udiff.Lines(oldContent, newContent)
	diff, err := udiff.ToUnified("a/"+filePath, "b/"+filePath, oldContent, edits, udiff.DefaultContextLines)
	if err != nil {
		return ""
	}
	return diff
}
