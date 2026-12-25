package waves

import (
	"fmt"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

// mixed is one board with every layout case: order keys, a loose card, a
// redundant edge, lifted edges, a card-level cycle, completed and scrapped
// children, blocking-side declarations and links that leave the root.
func mixed() *Board {
	a, b, c := named("a", "Design"), named("b", "Build", "a"), named("c", "Ship", "a", "b")
	a.Status, a.Order = "completed", "b"
	b.Order = "c"
	d := named("d", "Docs", "ext")
	d.Blocking = []string{"ext2", "c"}
	long := named("e", "Long way", "a")
	f := named("f", "After ship", "c", "e")
	gone := named("gone", "Scrapped", "a")
	gone.Status = "scrapped"
	k1 := &item.Item{ID: "k1", Parent: "g", Status: "todo", Type: "task", Title: "k1", BlockedBy: []string{"c"}}
	return board(a, b, c, d, long, f, gone,
		named("g", "Lifted target"),
		k1,
		named("x", "Cycle X", "y1"), named("y", "Cycle Y", "x1"),
		&item.Item{ID: "x1", Parent: "x", Status: "todo"},
		&item.Item{ID: "y1", Parent: "y", Status: "todo"},
		named("loose", "No links"),
		&item.Item{ID: "ext", Status: "todo"},
		&item.Item{ID: "ext2", Status: "todo"},
	)
}

// dumpLayout writes everything the layout decides, one line per card and edge.
func dumpLayout(b *Board) string {
	var out strings.Builder
	fmt.Fprintf(&out, "columns %v loose %v\n", b.Columns, b.Loose)
	for _, c := range b.byRank {
		fmt.Fprintf(&out, "card %s col %d row %d ext %d/%d redundant %d critical %v\n", c.id, c.col, c.row, c.extIn, c.extOut, b.Redundant(c.id), b.critCard[c.id])
	}
	for i, e := range b.edges {
		fmt.Fprintf(&out, "edge %s>%s lifted %v hidden %v critical %v\n", e.From, e.To, e.Lifted, e.Hidden, b.critEdge[i])
	}
	return out.String()
}

func TestMixedLayoutGolden(t *testing.T) {
	golden(t, "mixed_layout", dumpLayout(mixed()))
}

func TestMixedRenderGolden(t *testing.T) {
	golden(t, "mixed_render", render(t, mixed(), RenderOpts{Width: 240, Height: 80, Focus: "a", Critical: true}))
}
