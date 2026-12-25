// Package waves routes and renders the Waves board of the TUI: the layout of
// pkg/waves as fixed-size cards with lanes for the edges between them. The
// package is pure: it reads only the in-memory data.Index it is given and
// returns text, so the same input always yields byte-identical output.
//
// Routing (route.go) gives every drawn edge its pass-through rows and lanes.
// Render (render.go) paints a Board for one view state (focus, mark, dimmed
// cards, viewport).
package waves

import (
	"github.com/rierek/lif/internal/tui/data"
	"github.com/rierek/lif/pkg/item"
	layout "github.com/rierek/lif/pkg/waves"
)

// Card geometry. Cards are cardH rows high and cardW cells wide regardless of
// the terminal; consecutive card rows are pitch rows apart.
const (
	cardW = 26
	cardH = 5
	pitch = cardH + 1
)

// Edge is one card-level edge: To waits for From.
type Edge = layout.Edge

// Board is the routed layout. It does not depend on focus, mark or viewport:
// Render takes those as input.
type Board struct {
	*layout.Layout

	via    [][]int // aligned with Edges: row of the pass-through in every crossed column
	routes []*route
	colX   []int // left cell of every display column
	gaps   [][]*laneGroup
}

// Build lays out and routes the board of rootID's direct children. An unknown
// root yields an empty board.
func Build(idx *data.Index, rootID string) *Board {
	var items map[string]*item.Item
	if idx != nil {
		items = idx.ByID
	}
	b := &Board{Layout: layout.Build(items, rootID, func(s string) bool { return !data.IsOpenStatus(s) })}
	b.assignVias()
	b.route()
	return b
}

// drawn reports whether edge i is drawn.
func (b *Board) drawn(i int) bool { return !b.Edges[i].Hidden }

// y0 is the top canvas row of card row r.
func y0(r int) int { return r * pitch }

// midY is the canvas row where edges leave a card in card row r (inner row 2).
func midY(r int) int { return y0(r) + 2 }

// assignVias gives every drawn edge that spans more than one gap a
// pass-through row in each crossed column. The row is the height of the
// previous station when that row is free in the column, else a row below the
// cards of the column. Edges of the same source at the same height share a
// pass-through.
func (b *Board) assignVias() {
	b.via = make([][]int, len(b.Edges))
	cardRows := make([]map[int]bool, len(b.Columns))
	lastCard := make([]int, len(b.Columns))
	for i := range cardRows {
		cardRows[i] = map[int]bool{}
	}
	for _, c := range b.Cards {
		cardRows[c.Col][c.Row] = true
		lastCard[c.Col] = max(lastCard[c.Col], c.Row)
	}

	type key struct {
		from      string
		col, prev int
	}
	shared := map[key]int{}
	for i, e := range b.Edges {
		if !b.drawn(i) {
			continue
		}
		from, to := b.ByID[e.From], b.ByID[e.To]
		prev := from.Row
		for col := from.Col + 1; col < to.Col; col++ {
			k := key{e.From, col, prev}
			r, ok := shared[k]
			if !ok {
				r = prev
				if cardRows[col][r] {
					r = lastCard[col] + 1
					for cardRows[col][r] {
						r++
					}
				}
				cardRows[col][r] = true
				shared[k] = r
			}
			b.via[i] = append(b.via[i], r)
			prev = r
		}
	}
}
