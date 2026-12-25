package tui

// context_golden_test.go — the byte-exact yank texts, one golden file per
// format, so that the TUI and every other reader of pkg/copytext stay equal.
// Regenerate with: go test ./internal/tui/ -run TestYankGolden -update

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/copytext"
	"github.com/rierek/lif/pkg/item"
)

func yankGoldenBeans() []*item.Item {
	at := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	later := at.Add(36 * time.Hour)
	return []*item.Item{
		{ID: "ep-1", Title: "Epic: One | \"quoted\"", Status: "todo", Type: "epic", Tags: []string{"web", "tui"}, Order: "V",
			Blocking: []string{"un-1"}, CreatedAt: &at, UpdatedAt: &later, Extra: map[string]any{"goal": "ship it", "line": "release/x"},
			Body: "Intro.\n\n## First\n\n```sh\n# not a heading\n```\n\n### Deeper ###\n\n## Zweite Überschrift\n\nText.\n"},
		{ID: "tk-1", Title: "Task | with pipe", Status: "todo", Type: "task", Parent: "ep-1", CreatedAt: &at, UpdatedAt: &at, Body: "Child body.\n"},
		{ID: "tk-2", Title: "Task Two", Status: "in-progress", Type: "bug", Priority: "low", Parent: "ep-1", Order: "a"},
		{ID: "tk-3", Title: "Done task", Status: "completed", Type: "task", Priority: "critical", Parent: "ep-1", Body: "Finished.\n"},
		{ID: "gc-1", Title: "Grandchild", Status: "todo", Type: "task", Parent: "tk-1"},
		{ID: "un-1", Title: "Unrelated, no body", Status: "todo", Type: "task"},
	}
}

func TestYankGolden(t *testing.T) {
	m := fixtureModel(t, yankGoldenBeans())
	for _, c := range []struct {
		name, id string
		mode     copytext.Format
	}{
		{"full", "ep-1", copytext.Full},
		{"full-leaf", "un-1", copytext.Full},
		{"meta", "ep-1", copytext.Meta},
		{"toc", "ep-1", copytext.TOC},
		{"toc-leaf", "tk-1", copytext.TOC},
		{"item", "ep-1", copytext.Line},
		{"list", "ep-1", copytext.List},
		{"list-full", "ep-1", copytext.ListFull},
	} {
		var children []*item.Item
		if c.mode == copytext.List || c.mode == copytext.ListFull {
			children = m.yankChildren(c.id)
		}
		got, err := yankText(m.idx, m.idx.ByID[c.id], c.mode, children)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		path := filepath.Join("testdata", "yank", c.name+".golden")
		if *update {
			if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
				t.Fatal(err)
			}
			continue
		}
		want, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("golden missing (%s): %v", path, err)
		}
		if got != string(want) {
			t.Errorf("%s differs\n--- got ---\n%s\n--- want ---\n%s", c.name, got, want)
		}
	}
}
