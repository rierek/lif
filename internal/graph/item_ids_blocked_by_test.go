package graph

import (
	"context"
	"slices"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// The store links items by blocked_by only; a blocker named only in the
// target's blocked_by must count for hasBlocking, blockingId and noBlocking,
// and a completed blocker must not.
func TestQueryItemsBlockingFiltersSeeBlockedBy(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	for _, b := range []*item.Item{
		{ID: "gate", Slug: "gate", Title: "Gate", Status: "todo"},
		{ID: "waits", Slug: "waits", Title: "Waits", Status: "todo", BlockedBy: []string{"gate"}},
		{ID: "old", Slug: "old", Title: "Old", Status: "completed"},
		{ID: "freed", Slug: "freed", Title: "Freed", Status: "todo", BlockedBy: []string{"old"}},
		{ID: "pusher", Slug: "pusher", Title: "Pusher", Status: "todo", Blocking: []string{"target"}},
		{ID: "target", Slug: "target", Title: "Target", Status: "todo"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	yes := true
	run := func(f *model.ItemFilter) []string {
		t.Helper()
		items, err := resolver.Query().Items(ctx, f)
		if err != nil {
			t.Fatal(err)
		}
		var ids []string
		for _, b := range items {
			ids = append(ids, b.ID)
		}
		slices.Sort(ids)
		return ids
	}
	check := func(name string, got, want []string) {
		t.Helper()
		if !slices.Equal(got, want) {
			t.Errorf("%s = %v, want %v", name, got, want)
		}
	}
	check("hasBlocking", run(&model.ItemFilter{HasBlocking: &yes}), []string{"gate", "pusher"})
	check("blockingId waits", run(&model.ItemFilter{BlockingID: stringPtr("waits")}), []string{"gate"})
	check("blockingId freed (completed blocker)", run(&model.ItemFilter{BlockingID: stringPtr("freed")}), nil)
	check("blockingId target", run(&model.ItemFilter{BlockingID: stringPtr("target")}), []string{"pusher"})
	check("noBlocking", run(&model.ItemFilter{NoBlocking: &yes}), []string{"freed", "old", "target", "waits"})
	check("isBlocked", run(&model.ItemFilter{IsBlocked: &yes}), []string{"target", "waits"})
}

// The query sorts with the shared sorter and then lists a searched ID first,
// also under a blocking filter.
func TestQueryItemsSearchedIDStaysFirst(t *testing.T) {
	resolver, core := setupTestResolver(t)
	for _, b := range []*item.Item{
		{ID: "zz9", Slug: "zulu", Title: "Zulu", Status: "todo"},
		{ID: "aa1", Slug: "alpha", Title: "Alpha", Status: "todo", Body: "see zz9"},
		{ID: "ww3", Slug: "waits", Title: "Waits", Status: "todo", BlockedBy: []string{"zz9", "aa1"}},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	search, yes := "zz9", true
	items, err := resolver.Query().Items(context.Background(), &model.ItemFilter{Search: &search, HasBlocking: &yes})
	if err != nil {
		t.Fatal(err)
	}
	var ids []string
	for _, b := range items {
		ids = append(ids, b.ID)
	}
	if want := []string{"zz9", "aa1"}; !slices.Equal(ids, want) {
		t.Errorf("items = %v, want %v", ids, want)
	}
}
