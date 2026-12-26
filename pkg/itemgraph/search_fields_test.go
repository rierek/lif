package itemgraph

import (
	"context"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func TestSearchIn_ListAndCountsAgree(t *testing.T) {
	r := newTestResolver(t)
	for _, b := range []*item.Item{
		{ID: "tit1", Slug: "a", Title: "Phone"},
		{ID: "bod1", Slug: "b", Title: "Other", Body: "phone"},
		{ID: "tag1", Slug: "c", Title: "Third", Tags: []string{"phone"}},
	} {
		if err := r.Core.Create(b); err != nil {
			t.Fatalf("Create(%s) error = %v", b.ID, err)
		}
	}
	text := "phone"
	with := func(in ...model.SearchField) *model.ItemFilter {
		return &model.ItemFilter{Search: &text, SearchIn: in}
	}
	filters := []*model.ItemFilter{
		with(),
		with(model.SearchFieldTitle),
		with(model.SearchFieldMeta),
		with(model.SearchFieldTitle, model.SearchFieldBody, model.SearchFieldMeta),
		with(model.SearchFieldBody, model.SearchFieldTitle),
		{SearchIn: []model.SearchField{model.SearchFieldMeta}},
	}
	want := []int{2, 1, 1, 3, 2, 3}
	for i, n := range r.ItemCounts(filters) {
		ids, err := r.ItemIDs(context.Background(), filters[i])
		if err != nil {
			t.Fatalf("ItemIDs(%d) error = %v", i, err)
		}
		items, err := r.Items(context.Background(), filters[i])
		if err != nil {
			t.Fatalf("Items(%d) error = %v", i, err)
		}
		if n == nil || *n != want[i] || len(ids) != want[i] || len(items) != want[i] {
			t.Errorf("filter %d: count %v, ids %v, %d items, want %d", i, n, ids, len(items), want[i])
		}
	}
}
