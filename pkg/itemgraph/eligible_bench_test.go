package itemgraph

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// BenchmarkEligible times the picker's query at 3,000 items: itemIds for the
// items eligible as parent (or link target) of one task, alone and with a
// search text. 100 epics > 10 features each > 2 tasks each; every 25th title
// holds "needle".
func BenchmarkEligible(b *testing.B) {
	dir := filepath.Join(b.TempDir(), ".beans")
	if err := os.MkdirAll(dir, 0755); err != nil {
		b.Fatal(err)
	}
	core := itemcore.New(dir, config.Default())
	if err := core.Load(); err != nil {
		b.Fatal(err)
	}
	defer core.Close()

	n := 0
	add := func(typ, parent string) string {
		n++
		id := fmt.Sprintf("i%04d", n)
		word := "common"
		if n%25 == 0 {
			word = "needle"
		}
		if err := core.Create(&item.Item{ID: id, Slug: id, Title: fmt.Sprintf("%s %s %d", word, typ, n), Status: "todo", Type: typ, Parent: parent}); err != nil {
			b.Fatal(err)
		}
		return id
	}
	var task string
	for range 100 {
		epic := add("epic", "")
		for range 10 {
			feature := add("feature", epic)
			for range 2 {
				task = add("task", feature)
			}
		}
	}
	r := &CoreResolver{Core: core}
	needle, taskType := "needle", "task"
	ctx := context.Background()
	if _, err := r.ItemIDs(ctx, &model.ItemFilter{Search: &needle}); err != nil { // lazy index build
		b.Fatal(err)
	}

	for name, f := range map[string]*model.ItemFilter{
		"parent":             {EligibleParentFor: []string{task}},
		"parent+search":      {EligibleParentFor: []string{task}, Search: &needle},
		"link":               {EligibleLinkFor: &task},
		"link+search":        {EligibleLinkFor: &task, Search: &needle},
		"parentForType+text": {EligibleParentForType: &taskType, Search: &needle},
	} {
		b.Run(name, func(b *testing.B) {
			for range b.N {
				if _, err := r.ItemIDs(ctx, f); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
