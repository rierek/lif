package itemcore

import (
	"testing"

	"github.com/rierek/lif/pkg/item"
)

// A parent cycle (a -> b -> a, from hand-edited files) must not make an item
// its own descendant.
func TestIsDescendantOfParentCycle(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()
	for _, b := range []*item.Item{
		{ID: "a", Slug: "a", Title: "A"},
		{ID: "b", Slug: "b", Title: "B", Parent: "a"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	core.mu.Lock()
	core.items["a"].Parent = "b"
	core.mu.Unlock()

	if core.IsDescendantOf("a", "a") {
		t.Error("a is its own descendant")
	}
	if core.IsDescendantOf("b", "b") {
		t.Error("b is its own descendant")
	}
	if !core.IsDescendantOf("b", "a") || !core.IsDescendantOf("a", "b") {
		t.Error("a and b are each on the other's parent chain")
	}
}
