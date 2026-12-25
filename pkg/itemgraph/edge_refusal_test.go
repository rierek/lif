package itemgraph

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func TestEdgeMutationsRefuse(t *testing.T) {
	ctx := context.Background()
	r := wavesFixture(t)
	// d blocks a by d's own file, the other side of what addBlockedBy writes.
	createItems(t, r, &item.Item{ID: "w-d", Title: "d", Type: "task", Parent: "w-root", Blocking: []string{"w-a"}})
	blockedBy := func(waiting, blocker string) error {
		_, err := r.AddBlockedBy(ctx, waiting, blocker, nil)
		return err
	}
	blocking := func(blocker, waiting string) error {
		_, err := r.AddBlocking(ctx, blocker, waiting, nil)
		return err
	}
	cases := []struct {
		name string
		add  func() error
		want string
	}{
		{"declared here", func() error { return blockedBy("w-b", "w-a") }, "w-a already blocks w-b"},
		{"declared by the other file", func() error { return blockedBy("w-a", "w-d") }, "w-d already blocks w-a"},
		{"declared here, as blocking", func() error { return blocking("w-d", "w-a") }, "w-d already blocks w-a"},
		{"hidden", func() error { return blockedBy("w-c", "w-a") }, "w-a already blocks w-c (Waves hides this link)"},
		{"hidden, as blocking", func() error { return blocking("w-a", "w-c") }, "w-a already blocks w-c (Waves hides this link)"},
		{"cycle", func() error { return blockedBy("w-a", "w-c") }, "would create cycle: ["},
		{"itself", func() error { return blockedBy("w-a", "w-a") }, "item cannot be blocked by itself"},
		{"unknown", func() error { return blockedBy("w-a", "w-nope") }, "blocker item not found: w-nope"},
	}
	etags := func() (out []string) {
		for _, id := range []string{"w-a", "w-b", "w-c", "w-d"} {
			it, err := r.Core.Get(id)
			if err != nil {
				t.Fatal(err)
			}
			out = append(out, it.ETag())
		}
		return out
	}
	before := etags()
	for _, c := range cases {
		err := c.add()
		var invalid *itemcore.ValidationError
		if !errors.As(err, &invalid) || !strings.HasPrefix(err.Error(), c.want) {
			t.Errorf("%s: error = %v, want %q", c.name, err, c.want)
		}
	}
	if after := etags(); !slices.Equal(before, after) {
		t.Error("a refused mutation wrote an item")
	}
	// updateItem stays idempotent: a change of several items may name a link one of them has.
	if _, err := r.UpdateItem(ctx, "w-b", model.UpdateItemInput{AddBlockedBy: []string{"w-a"}}); err != nil {
		t.Errorf("updateItem with a present link: %v", err)
	}
}
