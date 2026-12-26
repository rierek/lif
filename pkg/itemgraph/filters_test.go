package itemgraph

import (
	"context"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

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
