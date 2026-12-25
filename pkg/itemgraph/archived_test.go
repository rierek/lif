package itemgraph

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// The queries answer the same before and after another process archives an
// item on a running store: archived items are in unless excludeArchived asks
// for them to be left out, and the Waves board keeps the archived child.
func TestQueriesAndArchivedItems(t *testing.T) {
	r := newTestResolver(t)
	ctx := context.Background()
	for _, b := range []*item.Item{
		{ID: "beans-root", Title: "root needle", Status: "in-progress", Type: "epic"},
		{ID: "beans-done", Title: "done needle", Status: "completed", Type: "task", Parent: "beans-root"},
		{ID: "beans-open", Title: "open needle", Status: "todo", Type: "task", Parent: "beans-root"},
	} {
		if err := r.Core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	if err := r.Core.StartWatching(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { r.Core.Unwatch() })

	all := []string{"beans-done", "beans-open", "beans-root"}
	shown := []string{"beans-open", "beans-root"}
	yes, no, needle := true, false, "needle"

	board := func() []string {
		t.Helper()
		w, err := r.Waves(ctx, "beans-root")
		if err != nil {
			t.Fatal(err)
		}
		var ids []string
		for _, n := range w.Nodes {
			ids = append(ids, n.Item.ID)
		}
		slices.Sort(ids)
		return ids
	}
	check := func(when string) {
		t.Helper()
		for _, c := range []struct {
			name   string
			filter *model.ItemFilter
			want   []string
		}{
			{"no filter", nil, all},
			{"false", &model.ItemFilter{ExcludeArchived: &no}, all},
			{"search", &model.ItemFilter{Search: &needle}, all},
			{"excluded", &model.ItemFilter{ExcludeArchived: &yes}, shown},
			{"excluded search", &model.ItemFilter{Search: &needle, ExcludeArchived: &yes}, shown},
		} {
			items, err := r.Items(ctx, c.filter)
			if err != nil {
				t.Fatal(err)
			}
			var got []string
			for _, b := range items {
				got = append(got, b.ID)
			}
			slices.Sort(got)
			if !slices.Equal(got, c.want) {
				t.Errorf("%s, %s: items = %v, want %v", when, c.name, got, c.want)
			}
			ids, err := r.ItemIDs(ctx, c.filter)
			if err != nil {
				t.Fatal(err)
			}
			slices.Sort(ids)
			if !slices.Equal(ids, c.want) {
				t.Errorf("%s, %s: itemIds = %v, want %v", when, c.name, ids, c.want)
			}
			counted := c.filter
			if counted == nil {
				counted = &model.ItemFilter{} // a count always comes with a filter
			}
			if n := r.ItemCounts([]*model.ItemFilter{counted})[0]; n == nil || *n != len(c.want) {
				t.Errorf("%s, %s: count = %v, want %d", when, c.name, n, len(c.want))
			}
		}
		if got := board(); !slices.Equal(got, []string{"beans-done", "beans-open"}) {
			t.Errorf("%s: waves = %v, want both children", when, got)
		}
	}

	// The done item moves into archive/ by another process's hand.
	other := itemcore.New(r.Core.Root(), config.Default())
	if err := other.Load(); err != nil {
		t.Fatal(err)
	}
	if err := other.Archive("beans-done", nil); err != nil {
		t.Fatal(err)
	}
	time.Sleep(500 * time.Millisecond) // well past the watcher's debounce
	if b, err := r.Core.Get("beans-done"); err != nil || !itemcore.IsArchivedPath(b.Path) {
		t.Fatalf("running store after archive = %+v, %v; want the archived item", b, err)
	}
	check("running")

	if err := r.Core.Load(); err != nil {
		t.Fatal(err)
	}
	check("fresh")
}
