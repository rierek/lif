package item

import (
	"cmp"
	"slices"
)

// SortByOrder sorts items in place by their fractional-index Order key alone.
//
// This is the shared "sibling order" used by the `order` command (placement)
// and `list --sort order` (display): items with a set Order come first,
// compared lexicographically by the Order string; items without an Order
// sort after all of those. Any remaining tie (most commonly two items that
// both have no Order) breaks on Title, case-insensitively, then on the ID,
// for determinism.
func SortByOrder(items []*Item) {
	slices.SortStableFunc(items, func(a, b *Item) int {
		return cmp.Or(compareManualOrder(a, b), compareTitle(a, b), cmp.Compare(a.ID, b.ID))
	})
}
