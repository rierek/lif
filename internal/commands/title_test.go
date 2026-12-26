package commands

import (
	"strings"
	"testing"
)

// An explicit empty title is refused like a blank one; only a missing title
// gets the default.
func TestEmptyTitleIsRefused(t *testing.T) {
	dir := integrityProject(t, map[string]string{"ex-one1--one.md": integrityItem("ex-one1", "One", "")})

	blank, _, _ := runLif(t, dir, "create", "   ", "--json")
	for _, args := range [][]string{
		{"create", "", "--json"},
		{"update", "ex-one1", "--title", "", "--json"},
	} {
		stdout, _, exit := runLif(t, dir, args...)
		if exit == 0 || !strings.Contains(stdout, `"code": "VALIDATION_ERROR"`) || !strings.Contains(stdout, "invalid title: must not be empty") {
			t.Errorf("lif %q: exit %d, stdout %s, want a title validation error", args, exit, stdout)
		}
		if args[0] == "create" && stdout != blank {
			t.Errorf(`lif create "" = %s, want the answer of a blank title %s`, stdout, blank)
		}
	}

	stdout, stderr, exit := runLif(t, dir, "create", "--json")
	if exit != 0 || !strings.Contains(stdout, `"title": "Untitled"`) {
		t.Errorf("lif create without a title: exit %d, stdout %s, stderr %s, want Untitled", exit, stdout, stderr)
	}
}
