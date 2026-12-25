package main

import (
	"path/filepath"
	"strings"
	"testing"
)

// One conflicted file does not keep the server from starting: it serves the
// rest, names the file and refuses a write to its item.
func TestServerStartsOnAnUnreadableFile(t *testing.T) {
	const conflicted = "---\ntitle: A\n<<<<<<< HEAD\nstatus: todo\n=======\nstatus: draft\n>>>>>>> other\n---\n"
	s := startServer(t, map[string]string{"e2e-bad1--bad.md": conflicted})

	if got := s.item(); got.Etag == "" {
		t.Errorf("the readable item = %+v", got)
	}
	var data struct {
		Item      *served
		Integrity struct {
			Findings []struct {
				Rule, File   string
				ConflictLine int
			}
		}
	}
	if code := s.gql(`{ item(id: "e2e-bad1") { etag } integrity { findings { rule file conflictLine } } }`, &data); code != "" {
		t.Fatal(code)
	}
	if data.Item != nil {
		t.Errorf("item of the unreadable file = %+v, want none", data.Item)
	}
	if f := data.Integrity.Findings; len(f) != 1 || f[0].Rule != "unreadable-file" || f[0].File != "e2e-bad1--bad.md" || f[0].ConflictLine != 3 {
		t.Errorf("findings = %+v, want the unreadable file alone", f)
	}

	const reason = "cannot read e2e-bad1--bad.md, nothing was written: the file holds unresolved Git conflict markers (line 3)"
	for _, write := range []string{
		`updateItem(id: "e2e-bad1", input: {title: "x"}) { id }`,
		`updateItems(changes: [{id: "e2e-bad1", input: {title: "x"}}]) { id }`,
		`deleteItem(id: "e2e-bad1")`,
	} {
		s.refused = ""
		s.gql("mutation { "+write+" }", nil)
		if !strings.Contains(s.refused, reason) {
			t.Errorf("%s: %q, want %q", write, s.refused, reason)
		}
	}
	if got := s.read(filepath.Join(s.project, ".lif", "e2e-bad1--bad.md")); got != conflicted {
		t.Errorf("the file changed: %q", got)
	}
}
