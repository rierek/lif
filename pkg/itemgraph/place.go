package itemgraph

import (
	"context"
	"errors"
	"slices"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// PlaceItem moves id among its siblings, the items with its parent and status,
// archived ones left out. anchorID names the sibling that BEFORE and AFTER
// refer to. The order keys of item.Place are written as one batch, so a refused
// check writes nothing: first the siblings that need a key, each under its
// current etag, then the item under ifMatch. It returns the item afterwards and
// the other items it wrote. An archived item is refused.
func (r *CoreResolver) PlaceItem(ctx context.Context, id string, position item.Placement, anchorID *string, ifMatch string) (placed *item.Item, others []*item.Item, err error) {
	b, err := r.Core.Get(id)
	if err != nil {
		return nil, nil, err
	}
	if itemcore.IsArchivedPath(b.Path) {
		return nil, nil, errArchivedOrder(b.ID)
	}
	// Here too: a placement that changes nothing still answers a stale ifMatch.
	if err := r.validateETag(b, &ifMatch); err != nil {
		return nil, nil, err
	}
	var anchor string
	if position == item.PlaceBefore || position == item.PlaceAfter {
		if anchor, err = r.placeAnchor(b, position, anchorID); err != nil {
			return nil, nil, err
		}
	}

	group := slices.DeleteFunc(r.Core.All(), func(s *item.Item) bool {
		return s.ID != b.ID && (s.Parent != b.Parent || s.Status != b.Status || itemcore.IsArchivedPath(s.Path))
	})
	r.Core.Config().Sorter().Sort(group, item.SortDefault, false)
	changes, err := item.Place(group, b.ID, position, anchor)
	if err != nil {
		return nil, nil, itemcore.Invalid("%w", err)
	}
	if len(changes) == 0 {
		return b, nil, nil
	}

	etags := make(map[string]string, len(group))
	for _, s := range group {
		etags[s.ID] = s.ETag()
	}
	etags[b.ID] = ifMatch
	batch := make([]ItemChange, len(changes))
	for i, c := range changes {
		etag := etags[c.ID]
		batch[i] = ItemChange{ID: c.ID, Input: model.UpdateItemInput{Order: &c.Order, IfMatch: &etag}}
	}
	written, err := r.UpdateItems(ctx, batch)
	if err != nil {
		return nil, nil, err
	}
	last := len(written) - 1 // the item's change is the last one
	return written[last], written[:last], nil
}

func errArchivedOrder(id string) error {
	return itemcore.Invalid("order is not kept for archived items: %s is archived", id)
}

// placeAnchor resolves the sibling that b is to stand before or after.
func (r *CoreResolver) placeAnchor(b *item.Item, position item.Placement, anchorID *string) (string, error) {
	if anchorID == nil || *anchorID == "" {
		return "", itemcore.Invalid("%s needs anchorId", position)
	}
	a, err := r.Core.Get(*anchorID)
	switch {
	case errors.Is(err, itemcore.ErrNotFound):
		return "", itemcore.Invalid("item not found: %s", *anchorID)
	case err != nil:
		return "", err
	case a.ID == b.ID:
		return "", itemcore.Invalid("cannot place an item relative to itself")
	case a.Parent != b.Parent:
		return "", itemcore.Invalid("order is scoped per parent: %s has a different parent than %s", a.ID, b.ID)
	case a.Status != b.Status:
		return "", itemcore.Invalid("order is kept per parent and status: %s has status %s", a.ID, a.Status)
	case itemcore.IsArchivedPath(a.Path):
		return "", errArchivedOrder(a.ID)
	}
	return a.ID, nil
}
