package itemgraph

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
)

// wavesFixture stores a board under w-root: a, b and c, with c waiting for a
// (hidden, as a-b-c says it already) and for b, one scrapped child and one
// child of b that waits for a child of a.
func wavesFixture(t *testing.T) *CoreResolver {
	t.Helper()
	r := newTestResolver(t)
	kid := func(id, parent string, blockedBy ...string) *item.Item {
		return &item.Item{ID: id, Title: id, Type: "task", Parent: parent, BlockedBy: blockedBy}
	}
	gone := kid("w-gone", "w-root", "w-a")
	gone.Status = "scrapped"
	createItems(t, r,
		&item.Item{ID: "w-root", Title: "root", Type: "epic"},
		kid("w-a", "w-root"),
		kid("w-b", "w-root", "w-a"),
		kid("w-c", "w-root", "w-a", "w-b"),
		gone,
		kid("w-a1", "w-a"),
		kid("w-b1", "w-b", "w-a1"),
	)
	return r
}

// board writes the waves of w-root as one line per node and edge.
func board(t *testing.T, r *CoreResolver) []string {
	t.Helper()
	w, err := r.Waves(context.Background(), "w-root")
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, n := range w.Nodes {
		out = append(out, fmt.Sprintf("%s %d,%d critical=%v", n.Item.ID, n.Column, n.Row, n.Critical))
	}
	for _, e := range w.Edges {
		out = append(out, fmt.Sprintf("%s>%s hidden=%v lifted=%v critical=%v", e.From, e.To, e.Hidden, e.Lifted, e.Critical))
	}
	return out
}

func TestWaves(t *testing.T) {
	ctx := context.Background()
	r := wavesFixture(t)
	want := []string{
		"w-a 0,0 critical=true",
		"w-b 1,0 critical=true",
		"w-c 2,0 critical=true",
		"w-a>w-b hidden=false lifted=false critical=true",
		"w-a>w-c hidden=true lifted=false critical=false",
		"w-b>w-c hidden=false lifted=false critical=true",
	}
	if got := board(t, r); !slices.Equal(got, want) {
		t.Errorf("board = %q, want %q", got, want)
	}

	// The next read shows the change: without b-c the edge a-c is drawn again.
	if _, err := r.RemoveBlockedBy(ctx, "w-c", "w-b", nil); err != nil {
		t.Fatal(err)
	}
	want = []string{
		"w-a 0,0 critical=true",
		"w-b 1,0 critical=true",
		"w-c 1,1 critical=true",
		"w-a>w-b hidden=false lifted=false critical=true",
		"w-a>w-c hidden=false lifted=false critical=true",
	}
	if got := board(t, r); !slices.Equal(got, want) {
		t.Errorf("after the removal = %q, want %q", got, want)
	}

	lifted, err := r.Waves(ctx, "w-b")
	if err != nil || len(lifted.Nodes) != 1 || len(lifted.Edges) != 0 {
		t.Errorf("waves of w-b = %+v, %v, want one node and no edge", lifted, err)
	}
	leaf, err := r.Waves(ctx, "w-c")
	if err != nil || leaf.Nodes == nil || leaf.Edges == nil || len(leaf.Nodes)+len(leaf.Edges) != 0 {
		t.Errorf("waves of a leaf = %+v, %v, want empty lists", leaf, err)
	}
	if _, err := r.Waves(ctx, "w-nope"); !errors.Is(err, itemcore.ErrNotFound) || err.Error() != "w-nope: item not found" {
		t.Errorf("waves of an unknown item = %v", err)
	}
}

func TestWavesLiftedEdge(t *testing.T) {
	r := wavesFixture(t)
	for _, waiting := range []string{"w-b", "w-c"} {
		if _, err := r.RemoveBlockedBy(context.Background(), waiting, "w-a", nil); err != nil {
			t.Fatal(err)
		}
	}
	if got, want := board(t, r), "w-a>w-b hidden=false lifted=true critical=true"; !slices.Contains(got, want) {
		t.Errorf("board = %q, want %q", got, want)
	}
}
