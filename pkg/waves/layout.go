// Package waves lays out the Waves board: the direct children of one root item
// in columns that follow the blocked_by edges between them, their stair rows,
// the edges that are hidden and the critical path. The TUI draws the layout
// (internal/tui/waves) and the server serves it (the waves query). The package
// is pure: it reads only the items it is given, so the same input always yields
// the same layout.
package waves

import (
	"cmp"
	"slices"
	"sort"

	"github.com/rierek/lif/pkg/item"
)

// scrapped is the one status that keeps a child off the board.
const scrapped = "scrapped"

// Edge is one card-level edge: To waits for From.
type Edge struct {
	From, To string
	// Lifted is true when the edge was lifted from items below the cards.
	Lifted bool
	// Hidden is true when the edge is not drawn: it is redundant (its target
	// already waits through other edges) or, inside a card-level cycle, it
	// runs against the column direction.
	Hidden bool
	// Critical is true when the edge is on a critical path.
	Critical bool
}

// Card is one visible direct child of the root.
type Card struct {
	ID   string
	Item *item.Item
	Col  int // display column
	Row  int // stair row
	// ExtIn counts the distinct blockers outside the root, ExtOut the distinct
	// items outside the root that wait on the card.
	ExtIn, ExtOut int
	// Redundant counts the hidden redundant edges with the card as source or
	// target.
	Redundant int
	// Critical is true when the card is on a critical path.
	Critical bool

	rank int // position in order sort, the tie-breaker everywhere
}

// Layout is the computed board.
type Layout struct {
	// Columns lists the card IDs of every display column from left to right,
	// each in row order. The loose column comes first when Loose is set.
	Columns [][]string
	// Loose reports whether Columns[0] is the loose column.
	Loose bool
	// Cards holds every card in order sort, ByID the same cards by item ID.
	Cards []*Card
	ByID  map[string]*Card
	// Edges holds every card-level edge, drawn and hidden, sorted by the order
	// of From, then of To.
	Edges []Edge
}

// Build lays out the direct children of rootID. items holds the whole store by
// ID; done reports the statuses that are finished work, which does not count
// on the critical path. An unknown root yields an empty layout.
func Build(items map[string]*item.Item, rootID string, done func(status string) bool) *Layout {
	l := &Layout{ByID: map[string]*Card{}}
	l.collectCards(items, rootID)
	l.collectEdges(items, rootID)
	l.hideRedundant()
	l.placeColumns()
	l.placeRows()
	l.findCritical(done)
	return l
}

// Pos returns the display column and the stair row of a card. ok is false for
// IDs that are not on the board.
func (l *Layout) Pos(id string) (col, row int, ok bool) {
	c, ok := l.ByID[id]
	if !ok {
		return 0, 0, false
	}
	return c.Col, c.Row, true
}

// Redundant returns the number of hidden redundant card-level edges that have
// the card as source or target.
func (l *Layout) Redundant(id string) int {
	if c := l.ByID[id]; c != nil {
		return c.Redundant
	}
	return 0
}

// cmpOrder sorts cards by their order key. Items without an order key come
// after all items with one; the ID breaks ties so the order is total.
func cmpOrder(a, b *item.Item) int {
	return cmp.Or(
		cmp.Compare(min(len(b.Order), 1), min(len(a.Order), 1)), // keyed first
		cmp.Compare(a.Order, b.Order),
		cmp.Compare(a.ID, b.ID),
	)
}

// collectCards makes the direct children of the root that are not scrapped
// the cards of the board, in order sort. Status never decides placement.
func (l *Layout) collectCards(items map[string]*item.Item, rootID string) {
	if rootID == "" {
		return // the top level is not a board
	}
	var kids []*item.Item
	for _, it := range items {
		if it.Parent == rootID && it.Status != scrapped {
			kids = append(kids, it)
		}
	}
	slices.SortFunc(kids, cmpOrder)
	for i, it := range kids {
		c := &Card{ID: it.ID, Item: it, rank: i}
		l.ByID[it.ID] = c
		l.Cards = append(l.Cards, c)
	}
}

type pair struct{ from, to string }

// owner finds the card an item belongs to: the item itself or its ancestor
// directly below the root. inside is true for every item of the root's
// subtree, also for scrapped children and their descendants (no card) and the
// root itself.
func (l *Layout) owner(items map[string]*item.Item, rootID, id string) (cardID string, inside bool) {
	for n := 0; n <= len(items); n++ {
		it, ok := items[id]
		if !ok {
			return "", false
		}
		if id == rootID {
			return "", true
		}
		if it.Parent == rootID {
			if _, ok := l.ByID[id]; ok {
				return id, true
			}
			return "", true
		}
		id = it.Parent
	}
	return "", false // parent cycle
}

// collectEdges derives the card-level edges. An item is blocked by X when its
// own blocked_by lists X or when X lists it in blocking; each pair counts
// once. Edges between descendants of two cards are lifted to the cards. Edges
// to items outside the root only count as hints on the card.
func (l *Layout) collectEdges(items map[string]*item.Item, rootID string) {
	ids := make([]string, 0, len(items))
	for id := range items {
		ids = append(ids, id)
	}
	sort.Strings(ids)

	seen := map[pair]bool{}
	var pairs []pair
	add := func(from, to string) {
		p := pair{from, to}
		_, okFrom := items[from]
		_, okTo := items[to]
		if from == to || !okFrom || !okTo || seen[p] {
			return
		}
		seen[p] = true
		pairs = append(pairs, p)
	}
	for _, id := range ids {
		it := items[id]
		for _, blocker := range it.BlockedBy {
			add(blocker, id)
		}
		for _, waiting := range it.Blocking {
			add(id, waiting)
		}
	}

	at := map[pair]int{}
	extIn := map[string]map[string]bool{}
	extOut := map[string]map[string]bool{}
	note := func(m map[string]map[string]bool, cardID, other string) {
		if m[cardID] == nil {
			m[cardID] = map[string]bool{}
		}
		m[cardID][other] = true
	}
	for _, p := range pairs {
		from, fromIn := l.owner(items, rootID, p.from)
		to, toIn := l.owner(items, rootID, p.to)
		switch {
		case from != "" && to != "" && from != to:
			k := pair{from, to}
			i, ok := at[k]
			if !ok {
				i = len(l.Edges)
				at[k] = i
				l.Edges = append(l.Edges, Edge{From: from, To: to, Lifted: true})
			}
			if p.from == from && p.to == to {
				l.Edges[i].Lifted = false
			}
		case from != "" && !toIn:
			note(extOut, from, p.to)
		case to != "" && !fromIn:
			note(extIn, to, p.from)
		}
	}
	for id, c := range l.ByID {
		c.ExtIn, c.ExtOut = len(extIn[id]), len(extOut[id])
	}
	sort.Slice(l.Edges, func(i, j int) bool {
		ei, ej := l.Edges[i], l.Edges[j]
		if fi, fj := l.ByID[ei.From].rank, l.ByID[ej.From].rank; fi != fj {
			return fi < fj
		}
		return l.ByID[ei.To].rank < l.ByID[ej.To].rank
	})
}

// hideRedundant hides every edge the reduction helper reports and counts it
// for both of its cards. Columns never change: a redundant edge adds no
// longer path.
func (l *Layout) hideRedundant() {
	list := make([]item.Edge, len(l.Edges))
	for i, e := range l.Edges {
		list[i] = item.Edge{From: e.From, To: e.To}
	}
	red := map[item.Edge]bool{}
	for _, r := range item.RedundantEdges(list) {
		red[r.Edge] = true
		l.ByID[r.From].Redundant++
		l.ByID[r.To].Redundant++
	}
	for i, e := range l.Edges {
		l.Edges[i].Hidden = red[item.Edge{From: e.From, To: e.To}]
	}
}

// placeColumns sets the display column of every card. A card with
// predecessors stands one column right of its rightmost predecessor. A card
// without edges stands in the column of its order predecessor, or in the loose
// column when it has no order either. Inside a card-level cycle the column
// computation cuts the edge that closes the cycle, so every card still gets a
// column; the cut edges, and any edge that does not run left to right, become
// hidden.
func (l *Layout) placeColumns() {
	preds := map[string][]string{}
	linked := map[string]bool{}
	for _, e := range l.Edges {
		preds[e.To] = append(preds[e.To], e.From)
		linked[e.From], linked[e.To] = true, true
	}

	col := map[string]int{}
	state := map[string]int{} // 1 visiting, 2 done
	var colOf func(id string) int
	colOf = func(id string) int {
		switch state[id] {
		case 2:
			return col[id]
		case 1:
			return -1 // closes a cycle: contributes nothing
		}
		state[id] = 1
		c := 0
		for _, p := range preds[id] {
			c = max(c, colOf(p)+1)
		}
		state[id], col[id] = 2, c
		return c
	}

	prev := -1 // column of the previous card that has an order key
	var loose []*Card
	for _, c := range l.Cards {
		switch {
		case !linked[c.ID] && c.Item.Order == "":
			loose = append(loose, c)
			continue
		case !linked[c.ID] && prev >= 0:
			c.Col = prev
		default:
			c.Col = colOf(c.ID)
		}
		if c.Item.Order != "" {
			prev = c.Col
		}
	}
	if len(loose) > 0 {
		l.Loose = true
		for _, c := range l.Cards {
			c.Col++
		}
		for _, c := range loose {
			c.Col = 0
		}
	}

	for i, e := range l.Edges {
		if l.ByID[e.To].Col <= l.ByID[e.From].Col {
			l.Edges[i].Hidden = true
		}
	}
}

// placeRows sets the stair row of every card, column by column from the left:
// the row of its first drawn predecessor in order, else the next free row; a
// taken row moves the card to the next free row below it.
func (l *Layout) placeRows() {
	first := map[string]*Card{} // first drawn predecessor by order
	for _, e := range l.Edges {
		if !e.Hidden && first[e.To] == nil {
			first[e.To] = l.ByID[e.From]
		}
	}
	want := func(c *Card) int {
		if p := first[c.ID]; p != nil {
			return p.Row
		}
		return 0
	}

	cols := make([][]*Card, 0)
	for _, c := range l.Cards {
		for len(cols) <= c.Col {
			cols = append(cols, nil)
		}
		cols[c.Col] = append(cols[c.Col], c)
	}
	l.Columns = make([][]string, len(cols))
	for ci, cs := range cols {
		wants := map[string]int{}
		for _, c := range cs {
			wants[c.ID] = want(c)
		}
		sort.SliceStable(cs, func(i, j int) bool { return wants[cs[i].ID] < wants[cs[j].ID] })
		used := map[int]bool{}
		for _, c := range cs {
			r := wants[c.ID]
			for used[r] {
				r++
			}
			used[r], c.Row = true, r
		}
		sort.SliceStable(cs, func(i, j int) bool { return cs[i].Row < cs[j].Row })
		for _, c := range cs {
			l.Columns[ci] = append(l.Columns[ci], c.ID)
		}
	}
}

// findCritical marks the critical path: the longest chain of drawn edges,
// counting only cards that are not done (remaining effort). A chain starts and
// ends at a card that is not done and has at least one edge. Every chain of
// the maximal length is marked.
func (l *Layout) findCritical(done func(status string) bool) {
	preds := map[string][]string{}
	succs := map[string][]string{}
	for _, e := range l.Edges {
		if !e.Hidden {
			preds[e.To] = append(preds[e.To], e.From)
			succs[e.From] = append(succs[e.From], e.To)
		}
	}
	// chain[id]: best weight of a chain from a card that is not done up to id
	// along next, visiting the cards in dependency order; -1 means there is
	// none.
	chain := func(order []*Card, next map[string][]string) map[string]int {
		best := map[string]int{}
		for _, c := range order {
			w := 1
			if done(c.Item.Status) { // done: weight 0
				w = 0
			}
			top := -1
			if w == 1 {
				top = 1
			}
			for _, n := range next[c.ID] {
				if best[n] >= 0 {
					top = max(top, best[n]+w)
				}
			}
			best[c.ID] = top
		}
		return best
	}
	// Drawn edges run to a higher column, so column order is topological.
	order := append([]*Card(nil), l.Cards...)
	sort.SliceStable(order, func(i, j int) bool { return order[i].Col < order[j].Col })
	ending := chain(order, preds)
	slices.Reverse(order)
	starting := chain(order, succs)

	onChain := func(e Edge) bool { return !e.Hidden && ending[e.From] >= 0 && starting[e.To] >= 0 }
	longest := 0
	for _, e := range l.Edges {
		if onChain(e) {
			longest = max(longest, ending[e.From]+starting[e.To])
		}
	}
	for i, e := range l.Edges {
		if onChain(e) && ending[e.From]+starting[e.To] == longest {
			l.Edges[i].Critical = true
			l.ByID[e.From].Critical, l.ByID[e.To].Critical = true, true
		}
	}
}
