package itemcore

import (
	"testing"

	"github.com/rierek/lif/pkg/item"
)

// A new parent ends the order among the old siblings; an order set in the same
// update stays; any other update keeps the order (D96).
func TestUpdateNewParentClearsOrder(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()
	for _, b := range []*item.Item{
		{ID: "e1", Slug: "e1", Title: "E1", Type: "epic"},
		{ID: "e2", Slug: "e2", Title: "E2", Type: "epic"},
		{ID: "t", Slug: "t", Title: "T", Type: "task", Parent: "e1", Order: "V"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}

	update := func(change func(*item.Item)) *item.Item {
		t.Helper()
		b, err := core.Get("t")
		if err != nil {
			t.Fatal(err)
		}
		change(b)
		if err := core.Update(b, nil); err != nil {
			t.Fatal(err)
		}
		got, err := core.Get("t")
		if err != nil {
			t.Fatal(err)
		}
		return got
	}

	if got := update(func(b *item.Item) { b.Title = "Renamed" }); got.Order != "V" {
		t.Errorf("title change: order = %q, want it kept", got.Order)
	}
	if got := update(func(b *item.Item) { b.Parent = "e2" }); got.Parent != "e2" || got.Order != "" {
		t.Errorf("new parent: parent = %q, order = %q, want e2 and no order", got.Parent, got.Order)
	}
	update(func(b *item.Item) { b.Order = "W" })
	if got := update(func(b *item.Item) { b.Parent, b.Order = "e1", "X" }); got.Parent != "e1" || got.Order != "X" {
		t.Errorf("new parent and order: parent = %q, order = %q, want e1 and X", got.Parent, got.Order)
	}
	if got := update(func(b *item.Item) { b.Parent = "" }); got.Order != "" {
		t.Errorf("parent removed: order = %q, want none", got.Order)
	}
}

// Deleting a parent makes its children roots; they keep no order key of the old
// siblings (D96).
func TestRemoveLinksToClearsOrderOfOrphans(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()
	for _, b := range []*item.Item{
		{ID: "e1", Slug: "e1", Title: "E1", Type: "epic"},
		{ID: "t", Slug: "t", Title: "T", Type: "task", Parent: "e1", Order: "V"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := core.RemoveLinksTo("e1"); err != nil {
		t.Fatal(err)
	}
	got, err := core.Get("t")
	if err != nil {
		t.Fatal(err)
	}
	if got.Parent != "" || got.Order != "" {
		t.Errorf("orphan: parent = %q, order = %q, want both empty", got.Parent, got.Order)
	}
}

// A refused update leaves the caller's item alone, order included.
func TestUpdateRefusedKeepsCallersOrder(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()
	for _, b := range []*item.Item{
		{ID: "e1", Slug: "e1", Title: "E1", Type: "epic"},
		{ID: "e2", Slug: "e2", Title: "E2", Type: "epic"},
		{ID: "t", Slug: "t", Title: "T", Type: "task", Parent: "e1", Order: "V"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	b, err := core.Get("t")
	if err != nil {
		t.Fatal(err)
	}
	b.Parent = "e2"
	stale := "stale"
	if err := core.Update(b, &stale); err == nil {
		t.Fatal("update with a wrong etag succeeded")
	}
	if b.Order != "V" {
		t.Errorf("order = %q after a refused update, want V", b.Order)
	}
}
