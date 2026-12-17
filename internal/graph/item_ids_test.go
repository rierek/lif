package graph

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func itemIDsOf(items []*item.Item) []string {
	ids := make([]string, len(items))
	for i, b := range items {
		ids[i] = b.ID
	}
	return ids
}

func TestQueryItemIDsMatchesItems(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	q := resolver.Query()

	mk := func(id, title, status, typ string, tags ...string) {
		t.Helper()
		if err := core.Create(&item.Item{ID: id, Slug: item.Slugify(title), Title: title, Status: status, Type: typ, Tags: tags}); err != nil {
			t.Fatal(err)
		}
	}
	mk("a1", "Alpha login", "todo", "task", "x")
	mk("b2", "Beta login", "in-progress", "bug", "y")
	mk("c3", "Gamma", "completed", "task", "x", "y")
	mk("d4", "Delta", "todo", "feature")

	filters := []*model.ItemFilter{
		nil,
		{Status: []string{"todo"}},
		{ExcludeStatus: []string{"completed"}, Type: []string{"task", "bug"}},
		{Tags: []string{"x"}, ExcludeTags: []string{"y"}},
		{Priority: []string{"normal"}},
		{Search: stringPtr("login")},
		{Search: stringPtr("login"), Status: []string{"todo"}},
	}
	for i, f := range filters {
		want, err := q.Items(ctx, f)
		if err != nil {
			t.Fatal(err)
		}
		got, err := q.ItemIds(ctx, f)
		if err != nil {
			t.Fatal(err)
		}
		w, g := itemIDsOf(want), slices.Clone(got)
		if f == nil || f.Search == nil {
			if !slices.Equal(w, g) {
				t.Errorf("filter %d: ids %v, items order %v", i, g, w)
			}
			continue
		}
		slices.Sort(w)
		slices.Sort(g)
		if !slices.Equal(w, g) {
			t.Errorf("filter %d: id set %v, want %v", i, g, w)
		}
	}
}

func TestQueryItemIDsSearchRelevanceOrder(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()

	// "zzz" (default status todo order would put a1 first): the best match must come first.
	for _, b := range []*item.Item{
		{ID: "a1", Slug: "a", Title: "Alpha", Status: "todo", Body: "mentions needle once among many other words words words words"},
		{ID: "b2", Slug: "b", Title: "needle needle", Status: "completed", Body: "needle"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	ids, err := resolver.Query().ItemIds(ctx, &model.ItemFilter{Search: stringPtr("needle")})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(ids, []string{"b2", "a1"}) {
		t.Errorf("relevance order = %v, want [b2 a1]", ids)
	}
	items, _ := resolver.Query().Items(ctx, &model.ItemFilter{Search: stringPtr("needle")})
	if got := itemIDsOf(items); !slices.Equal(got, []string{"a1", "b2"}) {
		t.Fatalf("items order = %v; test premise (items sorts by status) broken", got)
	}
}

func TestQueryItemIDsInvalidSearchIsError(t *testing.T) {
	resolver, core := setupTestResolver(t)
	createTestItem(t, core, "a1", "Alpha", "todo")

	ids, err := resolver.Query().ItemIds(context.Background(), &model.ItemFilter{Search: stringPtr(`"abc`)})
	if err == nil {
		t.Fatalf("want error, got ids %v", ids)
	}
	if !strings.Contains(err.Error(), `"abc`) {
		t.Errorf("error %q does not name the search text", err)
	}
}

func TestQueryItemIDsSearchSpeed(t *testing.T) {
	if testing.Short() {
		t.Skip("generated 6000-item store")
	}
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	for i := 0; i < 6000; i++ {
		w := "common"
		if i%50 == 0 {
			w = "needle"
		}
		b := &item.Item{ID: fmt.Sprintf("g%04d", i), Slug: fmt.Sprintf("g%04d", i), Title: fmt.Sprintf("%s item %d", w, i), Status: "todo", Body: "some body text"}
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	f := &model.ItemFilter{Search: stringPtr("needle")}
	if _, err := resolver.Query().ItemIds(ctx, f); err != nil { // lazy index build
		t.Fatal(err)
	}
	start := time.Now()
	ids, err := resolver.Query().ItemIds(ctx, f)
	d := time.Since(start)
	if err != nil {
		t.Fatal(err)
	}
	if len(ids) != 120 {
		t.Errorf("hits = %d, want 120", len(ids))
	}
	if d > 100*time.Millisecond {
		t.Errorf("one-word search on 6000 items took %v, want <= 100ms", d)
	}
}

func TestQueryItemIDsDescendantsAndBlockedFilters(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	q := resolver.Query()

	// root > mid > leaf; blocker blocks mid, so leaf is implicitly blocked.
	for _, b := range []*item.Item{
		{ID: "root", Slug: "root", Title: "Root zebra", Status: "todo", Type: "epic"},
		{ID: "mid", Slug: "mid", Title: "Mid zebra", Status: "todo", Type: "feature", Parent: "root"},
		{ID: "leaf", Slug: "leaf", Title: "Leaf zebra", Status: "todo", Type: "task", Parent: "mid"},
		{ID: "side", Slug: "side", Title: "Side", Status: "todo", Type: "task", Parent: "root"},
		{ID: "blocker", Slug: "blocker", Title: "Blocker zebra", Status: "todo", Type: "task", Blocking: []string{"mid"}},
		{ID: "stranger", Slug: "stranger", Title: "Stranger", Status: "todo", Type: "task"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	yes := true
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

	check("descendantsOf root", run(&model.ItemFilter{DescendantsOf: stringPtr("root")}), []string{"mid", "leaf", "side"})
	check("descendantsOf mid", run(&model.ItemFilter{DescendantsOf: stringPtr("mid")}), []string{"leaf"})
	check("descendantsOf leaf", run(&model.ItemFilter{DescendantsOf: stringPtr("leaf")}), []string{})
	check("isBlocked", run(&model.ItemFilter{IsBlocked: &yes}), []string{"mid", "leaf"})
	check("hasBlocking", run(&model.ItemFilter{HasBlocking: &yes}), []string{"blocker"})
	check("descendantsOf+isBlocked", run(&model.ItemFilter{DescendantsOf: stringPtr("root"), IsBlocked: &yes}), []string{"mid", "leaf"})
	check("descendantsOf+facet", run(&model.ItemFilter{DescendantsOf: stringPtr("root"), Type: []string{"task"}}), []string{"leaf", "side"})
	check("descendantsOf+search", run(&model.ItemFilter{DescendantsOf: stringPtr("root"), Search: stringPtr("zebra")}), []string{"mid", "leaf"})
	check("search+hasBlocking", run(&model.ItemFilter{HasBlocking: &yes, Search: stringPtr("zebra")}), []string{"blocker"})

	if _, err := q.ItemIds(ctx, &model.ItemFilter{DescendantsOf: stringPtr("nope")}); err == nil || !strings.Contains(err.Error(), "nope") {
		t.Errorf("unknown descendantsOf error = %v, want one naming \"nope\"", err)
	}
	if _, err := q.Items(ctx, &model.ItemFilter{DescendantsOf: stringPtr("nope")}); err == nil {
		t.Error("items(descendantsOf: unknown) returned no error")
	}
}
