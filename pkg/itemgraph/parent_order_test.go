package itemgraph

import (
	"context"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// A new parent drops the order key of the old siblings, by setParent and by
// updateItem(parent); updateItem(parent, order) keeps the order it names (D96).
func TestNewParentClearsOrder(t *testing.T) {
	r := newTestResolver(t)
	ctx := context.Background()
	for _, b := range []*item.Item{
		{ID: "e1", Slug: "e1", Title: "E1", Status: "todo", Type: "epic"},
		{ID: "e2", Slug: "e2", Title: "E2", Status: "todo", Type: "epic"},
		{ID: "t", Slug: "t", Title: "T", Status: "todo", Type: "task", Parent: "e1", Order: "V"},
	} {
		if err := r.Core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	order := func() string {
		t.Helper()
		b, err := r.Core.Get("t")
		if err != nil {
			t.Fatal(err)
		}
		return b.Order
	}
	reset := func(parent string) {
		t.Helper()
		in := model.UpdateItemInput{Parent: &parent, Order: new("V")}
		if _, err := r.UpdateItem(ctx, "t", in); err != nil {
			t.Fatal(err)
		}
		if order() != "V" {
			t.Fatalf("setup: order = %q, want V", order())
		}
	}

	if _, err := r.SetParent(ctx, "t", new("e2"), nil); err != nil {
		t.Fatal(err)
	}
	if got := order(); got != "" {
		t.Errorf("setParent: order = %q, want none", got)
	}

	reset("e2")
	if _, err := r.UpdateItem(ctx, "t", model.UpdateItemInput{Parent: new("e1")}); err != nil {
		t.Fatal(err)
	}
	if got := order(); got != "" {
		t.Errorf("updateItem(parent): order = %q, want none", got)
	}

	if _, err := r.UpdateItem(ctx, "t", model.UpdateItemInput{Parent: new("e2"), Order: new("W")}); err != nil {
		t.Fatal(err)
	}
	if got := order(); got != "W" {
		t.Errorf("updateItem(parent, order): order = %q, want W", got)
	}

	if _, err := r.UpdateItem(ctx, "t", model.UpdateItemInput{Title: new("Renamed")}); err != nil {
		t.Fatal(err)
	}
	if got := order(); got != "W" {
		t.Errorf("updateItem(title): order = %q, want it kept", got)
	}
}
