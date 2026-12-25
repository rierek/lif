package itemcore

import (
	"slices"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

// ParentRule is the one rule for which items may become the parent of a set of
// items (or of a new item of one type). It is built once per query; Allows
// then answers per candidate without walking the tree again.
type ParentRule struct {
	cfg        *config.Config
	validTypes []string
	excluded   map[string]bool
}

// ParentRule builds the parent rule for the items ids, whose types are types
// (one per item; for a new item, no ids and its one type). A candidate is
// eligible when its type is a valid parent type for every type, it is none of
// the ids, it is no descendant of any of them (that would be a cycle), and its
// own status is not an archive status; the statuses of its ancestors do not
// count.
func (c *Core) ParentRule(ids, types []string) *ParentRule {
	var valid []string
	for i, t := range types {
		parents := ValidParentTypes(c.config, t)
		if i == 0 {
			valid = parents
		} else {
			valid = slices.DeleteFunc(valid, func(p string) bool { return !slices.Contains(parents, p) })
		}
	}
	excluded := make(map[string]bool, len(ids))
	// ponytail: c.All() clones the whole store per build, O(n) per call and O(n²) in
	// nested filters (2.3 ms at 3,000 items); build the index under the read lock if it hurts.
	children := childIndex(c.All())
	for _, id := range ids {
		excluded[id] = true
		markDescendants(children, id, excluded)
	}
	return &ParentRule{cfg: c.config, validTypes: valid, excluded: excluded}
}

// Allows reports whether b may become the parent.
func (r *ParentRule) Allows(b *item.Item) bool {
	return !r.excluded[b.ID] && !r.cfg.IsArchiveStatus(b.Status) && slices.Contains(r.validTypes, b.Type)
}

// LinkRule is the one rule for which items may be a blocking or blocked-by
// target of an item: not the item, not one of its descendants and not one of
// its ancestors, because such a link could never be released (beans-o8bs).
type LinkRule struct {
	excluded map[string]bool
}

// LinkRule builds the link rule for the item id. An empty id (an item not yet
// created) excludes nothing.
func (c *Core) LinkRule(id string) *LinkRule {
	all := c.All()
	excluded := map[string]bool{id: true}
	markDescendants(childIndex(all), id, excluded)

	parents := make(map[string]string, len(all))
	for _, b := range all {
		parents[b.ID] = b.Parent
	}
	// A hand-edited parent loop ends the walk at the first item seen twice.
	for p := parents[id]; p != "" && p != id && !excluded[p]; p = parents[p] {
		excluded[p] = true
	}
	return &LinkRule{excluded: excluded}
}

// Allows reports whether b may be a link target.
func (r *LinkRule) Allows(b *item.Item) bool {
	return !r.excluded[b.ID]
}

// childIndex maps an item ID to the IDs of its children.
func childIndex(all []*item.Item) map[string][]string {
	children := make(map[string][]string)
	for _, b := range all {
		if b.Parent != "" {
			children[b.Parent] = append(children[b.Parent], b.ID)
		}
	}
	return children
}

// markDescendants adds every descendant of id to set. An ID already in set is
// not walked again, which also ends a hand-edited parent loop.
func markDescendants(children map[string][]string, id string, set map[string]bool) {
	queue := slices.Clone(children[id])
	for len(queue) > 0 {
		next := queue[0]
		queue = queue[1:]
		if set[next] {
			continue
		}
		set[next] = true
		queue = append(queue, children[next]...)
	}
}
