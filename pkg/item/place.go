package item

import (
	"fmt"
	"slices"
)

// Placement names where an item is to stand among its siblings.
type Placement string

// The placements. The values are those of the GraphQL enum Placement.
const (
	PlaceFirst  Placement = "FIRST"
	PlaceLast   Placement = "LAST"
	PlaceUp     Placement = "UP"
	PlaceDown   Placement = "DOWN"
	PlaceBefore Placement = "BEFORE"
	PlaceAfter  Placement = "AFTER"
)

// OrderChange is the order key one item has to get.
type OrderChange struct {
	ID    string
	Order string
}

// Place returns the order changes that put id at pos. group holds the items with
// one parent and status, id included, as Sorter.Sort(…, SortDefault) orders
// them; anchor is the sibling that PlaceBefore and PlaceAfter refer to.
//
// Afterwards the keys alone hold id at the target. Siblings without an order
// that stand before it get keys that keep their order. Where no key fits
// between the two neighbours, as few following siblings as possible get new
// ones too. Written one by one in the order returned, the changes never reorder
// the other siblings (unless a key was written by hand); the one of id is last.
//
// There is no change for up on the first, for down on the last and for an item
// that its key already holds at the target.
func Place(group []*Item, id string, pos Placement, anchor string) ([]OrderChange, error) {
	from := slices.IndexFunc(group, func(it *Item) bool { return it.ID == id })
	if from < 0 {
		return nil, fmt.Errorf("item %s is not in its sibling group", id)
	}
	rest := slices.Delete(slices.Clone(group), from, from+1)

	var to int // the index of id in the group once it is placed
	switch pos {
	case PlaceFirst:
		to = 0
	case PlaceLast:
		to = len(rest)
	case PlaceUp:
		to = max(from-1, 0)
	case PlaceDown:
		to = min(from+1, len(rest))
	case PlaceBefore, PlaceAfter:
		if anchor == id {
			return nil, fmt.Errorf("cannot place %s relative to itself", id)
		}
		to = slices.IndexFunc(rest, func(it *Item) bool { return it.ID == anchor })
		if to < 0 {
			return nil, fmt.Errorf("%s is not a sibling of %s", anchor, id)
		}
		if pos == PlaceAfter {
			to++
		}
	default:
		return nil, fmt.Errorf("unknown placement %q", pos)
	}
	if to == from {
		key := group[from].Order
		if pos == PlaceUp || pos == PlaceDown || // it is the first, or the last
			key != "" && (to == 0 || rest[to-1].Order < key) && (to == len(rest) || rest[to].Order == "" || key < rest[to].Order) {
			return nil, nil
		}
	}

	// Items with an order sort first, so the first one without ends that part.
	ordered := slices.IndexFunc(rest, func(it *Item) bool { return it.Order == "" })
	if ordered < 0 {
		ordered = len(rest)
	}
	placed := slices.Insert(rest, to, group[from])

	// placed[start:end] get new keys, between those of the items around them.
	start, end := min(to, ordered), to+1
	var keys []string
	for {
		var lo, hi string
		if start > 0 {
			lo = placed[start-1].Order
		}
		if end < len(placed) {
			hi = placed[end].Order
		}
		keys = make([]string, end-start)
		fillKeys(keys, lo, hi)
		if fits(keys, lo, hi) {
			break
		}
		// No room: take in the next follower. With none left, a hand-written
		// key before the range is in the way; with no bound keys always fit.
		if hi != "" {
			end++
		} else {
			start--
		}
	}

	changes := make([]OrderChange, 0, len(keys))
	add := func(i int) { changes = append(changes, OrderChange{ID: placed[i].ID, Order: keys[i-start]}) }
	for i := start; i < to; i++ {
		add(i)
	}
	for i := end - 1; i > to; i-- { // the last first, so that none overtakes the next
		add(i)
	}
	add(to)
	return changes, nil
}

// fits reports whether keys are valid order keys that ascend from lo to hi,
// "" meaning no bound.
func fits(keys []string, lo, hi string) bool {
	for _, key := range keys {
		if key <= lo || !IsValidOrderKey(key) {
			return false
		}
		lo = key
	}
	return hi == "" || lo < hi
}

// fillKeys sets ascending keys between lo and hi, "" meaning no bound. It halves
// the range rather than appending key after key, so that many keys stay short.
func fillKeys(keys []string, lo, hi string) {
	if len(keys) == 0 {
		return
	}
	mid := len(keys) / 2
	keys[mid] = OrderBetween(lo, hi)
	fillKeys(keys[:mid], lo, keys[mid])
	fillKeys(keys[mid+1:], keys[mid], hi)
}
