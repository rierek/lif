package graph

import (
	"context"
	"slices"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func TestQueryItemIDsEligibleFilters(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	q := resolver.Query()

	// m > e > f > task; e2 > f2; e3 is scrapped. Every title holds "zebra".
	for _, b := range []*item.Item{
		{ID: "m", Slug: "m", Title: "Zebra milestone", Status: "todo", Type: "milestone"},
		{ID: "e", Slug: "e", Title: "Zebra epic", Status: "todo", Type: "epic", Parent: "m"},
		{ID: "f", Slug: "f", Title: "Zebra feature", Status: "todo", Type: "feature", Parent: "e"},
		{ID: "t", Slug: "t", Title: "Zebra task", Status: "todo", Type: "task", Parent: "f"},
		{ID: "e2", Slug: "e2", Title: "Zebra zebra epic", Status: "todo", Type: "epic"},
		{ID: "f2", Slug: "f2", Title: "Zebra feature two", Status: "todo", Type: "feature", Parent: "e2"},
		{ID: "e3", Slug: "e3", Title: "Zebra scrapped epic", Status: "scrapped", Type: "epic"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	sorted := func(ids []string) []string { slices.Sort(ids); return ids }
	run := func(f *model.ItemFilter) []string {
		t.Helper()
		ids, err := q.ItemIds(ctx, f)
		if err != nil {
			t.Fatal(err)
		}
		return sorted(ids)
	}
	check := func(name string, got, want []string) {
		t.Helper()
		if !slices.Equal(got, sorted(want)) {
			t.Errorf("%s = %v, want %v", name, got, sorted(want))
		}
	}

	check("eligibleParentFor feature", run(&model.ItemFilter{EligibleParentFor: []string{"f"}}), []string{"m", "e", "e2"})
	check("eligibleParentFor task", run(&model.ItemFilter{EligibleParentFor: []string{"t"}}), []string{"m", "e", "e2", "f", "f2"})
	check("eligibleParentFor both", run(&model.ItemFilter{EligibleParentFor: []string{"f", "t"}}), []string{"m", "e", "e2"})
	check("eligibleParentForType", run(&model.ItemFilter{EligibleParentForType: stringPtr("feature")}), []string{"m", "e", "e2"})
	check("eligibleLinkFor", run(&model.ItemFilter{EligibleLinkFor: stringPtr("f")}), []string{"e2", "f2", "e3"})
	check("with facet", run(&model.ItemFilter{EligibleParentFor: []string{"t"}, Type: []string{"feature"}}), []string{"f", "f2"})

	// With a text the answer is the search order, narrowed; no re-sort.
	all, err := q.ItemIds(ctx, &model.ItemFilter{Search: stringPtr("zebra")})
	if err != nil {
		t.Fatal(err)
	}
	for name, f := range map[string]*model.ItemFilter{
		"parent": {EligibleParentFor: []string{"t"}, Search: stringPtr("zebra")},
		"link":   {EligibleLinkFor: stringPtr("f"), Search: stringPtr("zebra")},
	} {
		got, err := q.ItemIds(ctx, f)
		if err != nil {
			t.Fatal(err)
		}
		inSet := run(&model.ItemFilter{EligibleParentFor: f.EligibleParentFor, EligibleLinkFor: f.EligibleLinkFor})
		var want []string
		for _, id := range all {
			if slices.Contains(inSet, id) {
				want = append(want, id)
			}
		}
		if len(want) == 0 || !slices.Equal(got, want) {
			t.Errorf("%s+search = %v, want %v (search order, narrowed)", name, got, want)
		}
	}

	// Items, itemIds and the subscription answer from one filter; an unknown ID names field and ID.
	items, err := q.Items(ctx, &model.ItemFilter{EligibleLinkFor: stringPtr("f")})
	if err != nil || len(items) != 3 {
		t.Errorf("items(eligibleLinkFor) = %d items, err %v; want 3", len(items), err)
	}
	for field, f := range map[string]*model.ItemFilter{
		"eligibleParentFor": {EligibleParentFor: []string{"t", "nope"}},
		"eligibleLinkFor":   {EligibleLinkFor: stringPtr("nope")},
	} {
		if _, err := q.ItemIds(ctx, f); err == nil || !strings.Contains(err.Error(), field) || !strings.Contains(err.Error(), "nope") {
			t.Errorf("unknown ID in %s: error = %v, want one naming the field and \"nope\"", field, err)
		}
		if _, err := q.Items(ctx, f); err == nil {
			t.Errorf("items(%s: unknown) returned no error", field)
		}
	}
	// An empty ID in the list is as unknown as any other, not an empty answer.
	if _, err := q.ItemIds(ctx, &model.ItemFilter{EligibleParentFor: []string{"t", ""}}); err == nil || !strings.Contains(err.Error(), "eligibleParentFor") {
		t.Errorf("empty ID in eligibleParentFor: error = %v, want one naming the field", err)
	}
}
