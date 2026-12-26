package itemgraph

import (
	"context"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// An item without a priority is filtered as the sorter's default priority,
// the same rule createDefaults and the client's sort and facet counts read.
func TestPriorityFilterReadsEmptyAsTheDefaultPriority(t *testing.T) {
	cfg := config.Default()
	cfg.Items.DefaultPriority = "high"
	core := itemcore.New(t.TempDir(), cfg)
	bare := &item.Item{ID: "t-bare", Priority: ""}
	high := &item.Item{ID: "t-high", Priority: "high"}
	normal := &item.Item{ID: "t-normal", Priority: "normal"}
	items := []*item.Item{bare, high, normal}

	ids := func(got []*item.Item) []string {
		var out []string
		for _, b := range got {
			out = append(out, b.ID)
		}
		return out
	}
	cases := []struct {
		name   string
		filter model.ItemFilter
		want   []string
	}{
		{"only the default", model.ItemFilter{Priority: []string{"high"}}, []string{"t-bare", "t-high"}},
		{"only normal", model.ItemFilter{Priority: []string{"normal"}}, []string{"t-normal"}},
		{"not the default", model.ItemFilter{ExcludePriority: []string{"high"}}, []string{"t-normal"}},
		{"not normal", model.ItemFilter{ExcludePriority: []string{"normal"}}, []string{"t-bare", "t-high"}},
	}
	for _, c := range cases {
		got := ids(ApplyFilter(items, &c.filter, core))
		if len(got) != len(c.want) {
			t.Errorf("%s: got %v, want %v", c.name, got, c.want)
			continue
		}
		for i := range got {
			if got[i] != c.want[i] {
				t.Errorf("%s: got %v, want %v", c.name, got, c.want)
				break
			}
		}
	}
}

// Items sorts its hits; a searched ID stays first.
func TestItemsSearchKeepsTheIDFirst(t *testing.T) {
	r := newTestResolver(t)
	core := r.Core
	for _, b := range []*item.Item{
		{ID: "aaaa", Title: "Alpha", Body: "see zz99"},
		{ID: "zz99", Title: "Zulu"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	search := "zz99"
	got, err := r.Items(context.Background(), &model.ItemFilter{Search: &search})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].ID != "zz99" {
		t.Errorf("Items = %v, want zz99 first", got)
	}
}

// A search text over the limit is refused by name; one at the limit is not.
func TestSearchTextHasALimit(t *testing.T) {
	r := newTestResolver(t)
	ctx := context.Background()
	at, over := strings.Repeat("a", MaxSearchBytes), strings.Repeat("a", MaxSearchBytes+1)
	if _, err := r.Items(ctx, &model.ItemFilter{Search: &at}); err != nil {
		t.Errorf("Items with %d bytes: %v", len(at), err)
	}
	if _, err := r.Items(ctx, &model.ItemFilter{Search: &over}); err == nil || !strings.Contains(err.Error(), "1024") {
		t.Errorf("Items over the limit: error %v, want one that names 1024", err)
	}
	if _, err := r.ItemIDs(ctx, &model.ItemFilter{Search: &over}); err == nil || !strings.Contains(err.Error(), "1024") {
		t.Errorf("ItemIDs over the limit: error %v, want one that names 1024", err)
	}
	counts := r.ItemCounts([]*model.ItemFilter{{Search: &over}, {}})
	if counts[0] != nil || counts[1] == nil {
		t.Errorf("ItemCounts = %v, want nil for the refused text and a number for the other filter", counts)
	}
}
