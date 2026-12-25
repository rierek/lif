package itemgraph

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/itemgraph/model"
)

// The writes of the web UI keep the text of the extra keys they do not name.
func TestUpdatesKeepTheTextOfUntouchedExtraKeys(t *testing.T) {
	const extras = "ver: 1.10\nflag: yes # note\n# why\nowner: 'A'\nnum: 007\nlist:\n- 1.10\n- no\n"
	status := "in-progress"
	set := func(key, value string) []*model.ExtraKeyInput {
		return []*model.ExtraKeyInput{{Key: key, Value: value}}
	}
	for name, tc := range map[string]struct {
		input model.UpdateItemInput
		want  string
	}{
		"status":     {model.UpdateItemInput{Status: &status}, extras},
		"other key":  {model.UpdateItemInput{SetExtra: set("owner", "B")}, strings.Replace(extras, "'A'", "B", 1)},
		"new key":    {model.UpdateItemInput{SetExtra: set("a", "B")}, extras + "a: B\n"},
		"lost key":   {model.UpdateItemInput{UnsetExtra: []string{"ver"}}, strings.TrimPrefix(extras, "ver: 1.10\n")},
		"same value": {model.UpdateItemInput{SetExtra: set("owner", "A")}, extras},
	} {
		for _, batch := range []bool{false, true} {
			t.Run(name, func(t *testing.T) {
				r := newTestResolver(t)
				file := filepath.Join(r.Core.Root(), "beans-e1--e.md")
				if err := os.WriteFile(file, []byte("---\n# beans-e1\ntitle: E\nstatus: todo\n"+extras+"---\n\nbody\n\n"), 0o644); err != nil {
					t.Fatal(err)
				}
				if err := r.Core.Load(); err != nil {
					t.Fatal(err)
				}
				var err error
				if batch {
					_, err = r.UpdateItems(context.Background(), []ItemChange{{ID: "beans-e1", Input: tc.input}})
				} else {
					_, err = r.UpdateItem(context.Background(), "beans-e1", tc.input)
				}
				if err != nil {
					t.Fatal(err)
				}
				got, err := os.ReadFile(file)
				if err != nil {
					t.Fatal(err)
				}
				if !strings.HasSuffix(string(got), "Z\n"+tc.want+"---\n\nbody\n\n") {
					t.Errorf("batch %v: file is\n%s\nwant the extra keys\n%s", batch, got, tc.want)
				}
			})
		}
	}
}
