package item

import (
	"fmt"
	"slices"
	"strings"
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
// Siblings without an order that stand before the target get keys that keep
// their order; their changes come first, the one of id last. An item that
// already stands at the target gives no change.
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
		return nil, nil
	}

	// Items with an order sort first, so the first one without ends that part.
	ordered := slices.IndexFunc(rest, func(it *Item) bool { return it.Order == "" })
	if ordered < 0 {
		ordered = len(rest)
	}
	// rest[start:to] need a key, and so does id. All of them lie between lo and hi.
	start := min(to, ordered)
	var lo, hi string
	if start > 0 {
		lo = rest[start-1].Order
	}
	if to < ordered {
		hi = rest[to].Order
	}
	keys := make([]string, to-start+1)
	fillKeys(keys, lo, hi)

	// Two neighbours with one key, or a hand-written key, can leave no room.
	prev := lo
	for _, key := range keys {
		if key <= prev || hi != "" && key >= hi {
			var sides []string
			if start > 0 {
				sides = append(sides, fmt.Sprintf("after %s (order %q)", rest[start-1].ID, lo))
			}
			if to < ordered {
				sides = append(sides, fmt.Sprintf("before %s (order %q)", rest[to].ID, hi))
			}
			return nil, fmt.Errorf("no order key fits %s", strings.Join(sides, " and "))
		}
		prev = key
	}

	changes := make([]OrderChange, len(keys))
	for i, key := range keys[:len(keys)-1] {
		changes[i] = OrderChange{ID: rest[start+i].ID, Order: key}
	}
	changes[len(keys)-1] = OrderChange{ID: id, Order: keys[len(keys)-1]}
	return changes, nil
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
