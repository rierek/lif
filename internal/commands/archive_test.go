package commands

import (
	"strings"
	"testing"
)

// An item that is in the archive already is not moved, counted or named again.
func TestArchiveCountsOnlyTheItemsThisRunMoves(t *testing.T) {
	done := func(id string) string {
		return strings.Replace(integrityItem(id, "Done", ""), "status: todo", "status: completed", 1)
	}
	dir := integrityProject(t, map[string]string{
		"ex-old1--done.md":         done("ex-old1"),
		"archive/ex-old2--done.md": done("ex-old2"),
	})

	for _, want := range []string{"Archived 1 item(s)", "No items to archive"} {
		stdout, stderr, exit := runLif(t, dir, "archive", "--json")
		if exit != 0 || !strings.Contains(stdout, want) {
			t.Errorf("lif archive --json: exit %d, stdout %q, stderr %q, want %q", exit, stdout, stderr, want)
		}
	}
	if stdout, _, _ := runLif(t, dir, "archive"); !strings.Contains(stdout, "No items with archive status to archive.") {
		t.Errorf("lif archive = %q, want nothing to archive", stdout)
	}
}
