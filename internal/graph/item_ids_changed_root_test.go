package graph

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// A deleted descendantsOf root is the documented case that ends in an empty
// set (not an error, not silence).
func TestItemIdsChangedDeletedRootSendsEmptySet(t *testing.T) {
	resolver, core := setupTestResolver(t)
	if err := core.StartWatching(); err != nil {
		t.Fatal(err)
	}
	defer core.Unwatch()
	for _, b := range []*item.Item{
		{ID: "root", Slug: "root", Title: "Root", Status: "todo"},
		{ID: "kid", Slug: "kid", Title: "Kid", Status: "todo", Parent: "root"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ch, err := resolver.Subscription().ItemIdsChanged(ctx, &model.ItemFilter{DescendantsOf: stringPtr("root")})
	if err != nil {
		t.Fatal(err)
	}
	if got, ok := recvWithin(t, ch, 2*time.Second, "first set"); !ok || !slices.Equal(got, []string{"kid"}) {
		t.Fatalf("first set = %v, want [kid]", got)
	}
	if err := core.Delete("root", nil); err != nil {
		t.Fatal(err)
	}
	if got, ok := recvWithin(t, ch, 2*time.Second, "set after delete"); !ok || len(got) != 0 {
		t.Errorf("set after the root was deleted = %v, want empty", got)
	}
}
