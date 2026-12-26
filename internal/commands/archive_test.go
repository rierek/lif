package commands

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/internal/output"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
)

// One refused item neither stops the others nor goes unnamed.
func TestArchiveGoesOnPastARefusedItem(t *testing.T) {
	setupDeleteTest(t)
	old := archiveJSON
	archiveJSON = true
	t.Cleanup(func() { archiveJSON = old })
	var items []*item.Item
	for _, id := range []string{"beans-arc1", "beans-arc2", "beans-arc3"} {
		b := &item.Item{ID: id, Slug: "done", Title: "Done", Status: "completed", Type: "task"}
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
		items = append(items, b)
	}
	// A folder of the second item's name stands where its file would go.
	if err := os.MkdirAll(filepath.Join(core.Root(), itemcore.ArchiveDir, items[1].Path), 0o755); err != nil {
		t.Fatal(err)
	}

	var runErr error
	out := captureTagStdout(t, func() { runErr = archiveCmd.RunE(archiveCmd, nil) })

	if runErr == nil || !output.Emitted(runErr) {
		t.Errorf("error = %v, want the emitted failure that sets the exit code", runErr)
	}
	var resp output.Response
	if err := json.Unmarshal(out, &resp); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	if resp.Success || resp.Count != 2 || resp.Code != output.ErrValidation || len(resp.Refused) != 1 ||
		resp.Refused[0].ID != "beans-arc2" || !strings.HasSuffix(resp.Refused[0].Error, "exists already") {
		t.Errorf("response = %s", out)
	}
	for i, want := range []bool{true, false, true} {
		if got := core.IsArchived(items[i].ID); got != want {
			t.Errorf("%s archived = %v, want %v", items[i].ID, got, want)
		}
	}
}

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
