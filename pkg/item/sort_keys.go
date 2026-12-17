package item

import (
	"cmp"
	"slices"
	"strings"
	"time"
)

// Sort keys understood by Sorter.Sort. SortDefault (the empty key) is the
// status, manual order, priority, type, title order for the siblings of one
// parent; an unknown key falls back to it. SortDefaultFlat is the same without
// manual order, for lists across parents: Order is a fractional index per
// parent, so comparing it across parents would let any item with an Order beat
// a critical item without one.
const (
	SortDefault     = ""
	SortDefaultFlat = "default-flat"
	SortOrder       = "order"
	SortPriority    = "priority"
	SortUpdated     = "updated"
	SortCreated     = "created"
	SortTitle       = "title"
	SortStatus      = "status"
	SortID          = "id"
)

// Sorter is the one place that orders items for the CLI, the TUI and the web
// API. It holds the configured status, priority and type lists; a value
// outside its list ranks after every listed one. Sort ends every key on the
// ID, so equal items keep one order whatever the input order was.
type Sorter struct {
	status, priority, typ rankTable
	defaultPriority       string
}

// rankTable maps a value to its list position; unlisted values rank len(list).
type rankTable struct {
	pos map[string]int
	n   int
}

func newRankTable(names []string) rankTable {
	t := rankTable{pos: make(map[string]int, len(names)), n: len(names)}
	for i, name := range names {
		t.pos[name] = i
	}
	return t
}

// listedDefault is want when list has it, else "normal", else list[0]; "normal"
// for an empty list.
func listedDefault(list []string, want string) string {
	for _, v := range []string{want, "normal"} {
		if slices.Contains(list, v) {
			return v
		}
	}
	if len(list) > 0 {
		return list[0]
	}
	return "normal"
}

func (t rankTable) rank(v string) int {
	if r, ok := t.pos[v]; ok {
		return r
	}
	return t.n
}

// NewSorter builds a Sorter over the configured lists. An item without a
// priority counts as defaultPriority when the priority list has it, else as
// "normal", else as the first listed priority.
func NewSorter(statusNames, priorityNames, typeNames []string, defaultPriority string) *Sorter {
	return &Sorter{
		status:          newRankTable(statusNames),
		priority:        newRankTable(priorityNames),
		typ:             newRankTable(typeNames),
		defaultPriority: listedDefault(priorityNames, defaultPriority),
	}
}

// DefaultPriority is the priority an item without one counts as: the one
// NewSorter resolved (see listedDefault).
func (s *Sorter) DefaultPriority() string { return s.defaultPriority }

// Sort orders items in place by key. desc reverses the finished ordering, so
// every key gains a direction; with SortOrder the reversal also flips the
// parent groups.
func (s *Sorter) Sort(items []*Item, key string, desc bool) {
	if key == SortOrder {
		sortGroupedByOrder(items)
	} else {
		byKey := s.Comparator(key)
		slices.SortStableFunc(items, func(a, b *Item) int { return cmp.Or(byKey(a, b), cmp.Compare(a.ID, b.ID)) })
	}
	if desc {
		slices.Reverse(items)
	}
}

// Comparator returns the comparison of one sort key, with no ID tie-break: two
// items equal under the key compare 0, so a caller that sorts stably on top of
// another order keeps that order for them. Sort adds the ID tie-break.
func (s *Sorter) Comparator(key string) func(a, b *Item) int {
	switch key {
	case SortCreated:
		return func(a, b *Item) int { return newestFirst(a.CreatedAt, b.CreatedAt) }
	case SortUpdated:
		return func(a, b *Item) int { return newestFirst(a.UpdatedAt, b.UpdatedAt) }
	case SortTitle:
		return compareTitle
	case SortStatus:
		return func(a, b *Item) int { return cmp.Compare(s.status.rank(a.Status), s.status.rank(b.Status)) }
	case SortPriority:
		return s.comparePriority
	case SortID:
		return func(a, b *Item) int { return cmp.Compare(a.ID, b.ID) }
	case SortDefaultFlat:
		return s.compareDefaultFlat
	default:
		return s.compareDefault
	}
}

// compareDefault: status, then manual order (items with one first), priority,
// type and case-insensitive title.
func (s *Sorter) compareDefault(a, b *Item) int {
	return cmp.Or(
		cmp.Compare(s.status.rank(a.Status), s.status.rank(b.Status)),
		compareManualOrder(a, b),
		s.comparePriorityTypeTitle(a, b),
	)
}

// compareDefaultFlat is compareDefault without manual order.
func (s *Sorter) compareDefaultFlat(a, b *Item) int {
	return cmp.Or(
		cmp.Compare(s.status.rank(a.Status), s.status.rank(b.Status)),
		s.comparePriorityTypeTitle(a, b),
	)
}

func (s *Sorter) comparePriorityTypeTitle(a, b *Item) int {
	return cmp.Or(
		s.comparePriority(a, b),
		cmp.Compare(s.typ.rank(a.Type), s.typ.rank(b.Type)),
		compareTitle(a, b),
	)
}

func (s *Sorter) comparePriority(a, b *Item) int {
	return cmp.Compare(s.priority.rank(s.priorityOf(a)), s.priority.rank(s.priorityOf(b)))
}

func (s *Sorter) priorityOf(it *Item) string {
	if it.Priority == "" {
		return s.defaultPriority
	}
	return it.Priority
}

func compareTitle(a, b *Item) int {
	return cmp.Compare(strings.ToLower(a.Title), strings.ToLower(b.Title))
}

// compareManualOrder puts items with an Order before items without, and
// compares two Orders as strings.
func compareManualOrder(a, b *Item) int {
	switch {
	case a.Order != "" && b.Order == "":
		return -1
	case a.Order == "" && b.Order != "":
		return 1
	default:
		return cmp.Compare(a.Order, b.Order)
	}
}

// newestFirst orders newest first; a missing time ranks last.
func newestFirst(a, b *time.Time) int {
	switch {
	case a == nil && b == nil:
		return 0
	case a == nil:
		return 1
	case b == nil:
		return -1
	default:
		return b.Compare(*a)
	}
}

// sortGroupedByOrder sorts the siblings of each parent by SortByOrder (Order is
// a fractional index per parent, so sorting the flat list by Order alone would
// interleave unrelated groups). Groups keep the order of their first member in
// the input.
func sortGroupedByOrder(items []*Item) {
	var parents []string
	groups := make(map[string][]*Item)
	for _, it := range items {
		if _, ok := groups[it.Parent]; !ok {
			parents = append(parents, it.Parent)
		}
		groups[it.Parent] = append(groups[it.Parent], it)
	}
	out := items[:0:0]
	for _, p := range parents {
		SortByOrder(groups[p])
		out = append(out, groups[p]...)
	}
	copy(items, out)
}
