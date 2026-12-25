package graph

import (
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// archiveFilter decides which items one itemChanged subscriber sees: the live
// ones, with onlyArchived the archived ones, with includeArchived all. A
// subscriber with a part of the store must never learn of the other part, yet
// it has to be told when an item it holds moves there: that arrives as a
// DELETED event. known tracks the IDs the subscriber holds, so a DELETED event
// for an item it never saw stays out.
//
// Not safe for concurrent use; the subscription goroutine owns it.
type archiveFilter struct {
	// visible is nil for a subscriber that sees every item.
	visible func(*item.Item) bool
	known   map[string]struct{}
}

func newArchiveFilter(includeArchived, onlyArchived bool) *archiveFilter {
	f := &archiveFilter{known: map[string]struct{}{}}
	switch {
	case onlyArchived:
		f.visible = func(b *item.Item) bool { return itemcore.IsArchivedPath(b.Path) }
	case !includeArchived:
		f.visible = func(b *item.Item) bool { return !itemcore.IsArchivedPath(b.Path) }
	}
	return f
}

// snapshot returns the items the subscriber may see and resets what it holds
// to exactly those. The returned slice reuses items' backing array.
func (f *archiveFilter) snapshot(items []*item.Item) []*item.Item {
	clear(f.known)
	if f.visible == nil {
		return items
	}
	visible := items[:0]
	for _, b := range items {
		if !f.visible(b) {
			continue
		}
		f.known[b.ID] = struct{}{}
		visible = append(visible, b)
	}
	return visible
}

// event maps an itemcore event to the GraphQL event the subscriber gets, or
// false when it stays out.
func (f *archiveFilter) event(ev itemcore.ItemEvent) (*model.ItemChangeEvent, bool) {
	gql := &model.ItemChangeEvent{ItemID: ev.ItemID, Item: ev.Item}
	switch ev.Type {
	case itemcore.EventCreated:
		gql.Type = model.ChangeTypeCreated
	case itemcore.EventUpdated:
		gql.Type = model.ChangeTypeUpdated
	case itemcore.EventDeleted:
		gql.Type = model.ChangeTypeDeleted
	}
	if f.visible == nil {
		return gql, true
	}

	_, held := f.known[ev.ItemID]
	switch {
	case ev.Type == itemcore.EventDeleted:
		delete(f.known, ev.ItemID)
		return gql, held
	case ev.Item != nil && !f.visible(ev.Item):
		if !held {
			return nil, false
		}
		delete(f.known, ev.ItemID)
		return &model.ItemChangeEvent{Type: model.ChangeTypeDeleted, ItemID: ev.ItemID}, true
	default:
		if !held {
			gql.Type = model.ChangeTypeCreated // an item from the other part is new to this subscriber
		}
		f.known[ev.ItemID] = struct{}{}
		return gql, true
	}
}
