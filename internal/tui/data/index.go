package data

import (
	"github.com/rierek/lif/pkg/item"
	"sync/atomic"

	"github.com/rierek/lif/pkg/config"
)

// Index is an in-memory snapshot over a set of beans, built once per
// load/reload from Store.Items() output -- there is no incremental update
// path (YAGNI): a reload just builds a fresh Index.
//
// ByID and Children are exported for cheap read access. Consumers MUST NOT
// mutate the maps, their slices, or the underlying *Bean values -- this is
// not enforced by the type system, only by convention. All ordering must go
// through sortSiblings; do not re-sort or append to Children entries directly.
type Index struct {
	// ByID looks up a bean by its short ID.
	ByID map[string]*item.Item
	// Children maps a parent ID to its direct children, sorted
	// Status -> manual order -> Priority -> Type -> Title (see sortSiblings).
	Children map[string][]*item.Item

	beans []*item.Item
}

// NewIndex builds an Index over beans. Callers must not mutate the slice
// (or its elements) afterward -- Index holds pointers into it.
func NewIndex(beans []*item.Item) *Index {
	idx := &Index{
		ByID:     make(map[string]*item.Item, len(beans)),
		Children: make(map[string][]*item.Item),
		beans:    make([]*item.Item, 0, len(beans)),
	}

	for _, b := range beans {
		idx.ByID[b.ID] = b
		idx.beans = append(idx.beans, b)

		if b.Parent != "" {
			idx.Children[b.Parent] = append(idx.Children[b.Parent], b)
		}
	}

	for parent := range idx.Children {
		sortSiblings(idx.Children[parent])
	}

	return idx
}

// WithTag returns all beans carrying tag, sorted by SortBeans.
func (idx *Index) WithTag(tag string) []*item.Item {
	var tagged []*item.Item
	for _, b := range idx.beans {
		for _, t := range b.Tags {
			if t == tag {
				tagged = append(tagged, b)
				break
			}
		}
	}

	SortBeans(tagged)
	return tagged
}

// enums is the ORDERED status/type/priority single source: the project's
// configured lists (SetConfig), or the built-in lif defaults before any
// config is applied. The rank maps are DERIVED from the slices (position ==
// rank), not maintained as a second, independently authored order.
// box_filter_facets.go's buildFilterItems and the combined value menu
// (box_menu_value.go) consume the exported accessors (StatusValues/
// TypeValues/PriorityValues) instead of hard-coding values.
type enums struct {
	cfg                         *config.Config
	statuses, types, priorities []string
	sorter                      *item.Sorter
}

func newEnums(cfg *config.Config, statuses, types, priorities []string) *enums {
	e := &enums{cfg: cfg, statuses: statuses, types: types, priorities: priorities}
	if cfg != nil {
		e.sorter = cfg.Sorter()
	} else {
		e.sorter = item.NewSorter(statuses, priorities, types, "")
	}
	return e
}

// cur is swapped atomically: SetConfig runs on the UI goroutine, sorting may
// run on command goroutines.
var cur atomic.Pointer[enums]

var (
	builtinStatuses   = []string{"in-progress", "todo", "draft", "completed", "scrapped"}
	builtinTypes      = []string{"milestone", "epic", "bug", "feature", "task"}
	builtinPriorities = []string{"critical", "high", "normal", "low", "deferred"}
)

func init() { cur.Store(newEnums(nil, builtinStatuses, builtinTypes, builtinPriorities)) }

// SetConfig makes the project's configured status, type and priority lists
// (and type ranks) the single source for menus, forms, sorting and parent
// candidates. nil restores the built-in defaults.
func SetConfig(cfg *config.Config) {
	if cfg == nil {
		cur.Store(newEnums(nil, builtinStatuses, builtinTypes, builtinPriorities))
		return
	}
	cur.Store(newEnums(cfg, cfg.StatusNames(), cfg.TypeNames(), cfg.PriorityNames()))
}

// ActiveConfig returns the config SetConfig installed, or the built-in
// defaults before any config is applied.
func ActiveConfig() *config.Config {
	if c := cur.Load().cfg; c != nil {
		return c
	}
	return config.Default()
}

// ConfiguredColors returns the colour specs (tone name or hex) the active
// config sets, keyed by status/type/priority name: every entry of the merged
// lists with a non-empty colour. Without a config the built-in defaults apply.
func ConfiguredColors() (status, typ, priority map[string]string) {
	cfg := ActiveConfig()
	status, typ, priority = map[string]string{}, map[string]string{}, map[string]string{}
	set := func(dst map[string]string, name, color string) {
		if color != "" {
			dst[name] = color
		}
	}
	for _, v := range cfg.StatusList() {
		set(status, v.Name, v.Color)
	}
	for _, v := range cfg.TypeList() {
		set(typ, v.Name, v.Color)
	}
	for _, v := range cfg.PriorityList() {
		set(priority, v.Name, v.Color)
	}
	return
}

// IsOpenStatus reports whether s counts as "open": every status that is not an
// archive status of the project config (completed and scrapped by default).
func IsOpenStatus(s string) bool { return !cur.Load().cfg.IsArchiveStatus(s) }

// StatusScrapped is the one status the TUI hides from graphs: the status
// `lif scrap` sets, an archive status that archive alone cannot tell apart
// from "completed" (see internal/commands/childindex.go for the same rule).
// Every other "is it done" question goes through IsOpenStatus.
const StatusScrapped = "scrapped"

// IsScrapped reports whether s is the scrap status.
func IsScrapped(s string) bool { return s == StatusScrapped }

// EffectivePriority is the priority an item counts as: its own, else the
// configured default (an unset priority is not a tier of its own).
func EffectivePriority(p string) string {
	if p == "" {
		return DefaultPriority()
	}
	return p
}

// DefaultStatus, DefaultType and DefaultPriority return the value the create
// form preselects: the project's configured default, else lif's usual
// default (todo, task, normal), else the first entry of the list.
func DefaultStatus() string {
	return pick(cur.Load().statuses, cur.Load().cfg.GetDefaultStatus(), "todo")
}
func DefaultType() string     { return pick(cur.Load().types, cur.Load().cfg.GetDefaultType(), "task") }
func DefaultPriority() string { return defaultPriorityOf(cur.Load()) }

// defaultPriorityOf is DefaultPriority for one enums snapshot, so a caller
// that already holds the snapshot reads the same rule.
func defaultPriorityOf(e *enums) string {
	return pick(e.priorities, e.cfg.GetDefaultPriority(), "normal")
}

// pick returns the first of want, fallback that is in list, else list[0].
func pick(list []string, want, fallback string) string {
	for _, v := range []string{want, fallback} {
		for _, l := range list {
			if v != "" && l == v {
				return v
			}
		}
	}
	return list[0]
}

// StatusValues returns the status enum in tier order. A defensive copy --
// callers must not be able to mutate the shared slice through the returned
// value.
func StatusValues() []string { return append([]string(nil), cur.Load().statuses...) }

// TypeValues returns the type enum in tier order (defensive copy, see
// StatusValues).
func TypeValues() []string { return append([]string(nil), cur.Load().types...) }

// PriorityValues returns the priority enum in tier order (defensive copy,
// see StatusValues).
func PriorityValues() []string { return append([]string(nil), cur.Load().priorities...) }

// sortSiblings sorts the children of one parent in the default order of
// pkg/item (status, manual order, priority, type, title). Manual order is a
// fractional index per parent, so it only compares within one sibling list.
func sortSiblings(beans []*item.Item) {
	cur.Load().sorter.Sort(beans, item.SortDefault, false)
}

// SortBeans is the single-source sort for every list across parents (status,
// priority, type, title, then ID; no manual order) that a consumer OUTSIDE this
// package assembles itself, e.g. resolved Blocking/BlockedBy IDs (I03): a
// second, ad-hoc tie-break in the tui package would violate the "single place
// sort order is defined" contract. An empty priority counts as the configured
// default priority (normal unless the config says otherwise).
func SortBeans(beans []*item.Item) {
	cur.Load().sorter.Sort(beans, item.SortDefaultFlat, false)
}

// Comparator returns the comparison of one pkg/item sort key (item.SortStatus,
// item.SortPriority, ...) over the active config, with no ID tie-break.
func Comparator(key string) func(a, b *item.Item) int { return cur.Load().sorter.Comparator(key) }
