package itemgraph

import (
	"context"
	"errors"
	"fmt"

	"github.com/rierek/lif/internal/gitutil"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// ErrUnknownRoot marks a descendantsOf filter whose root item does not exist.
var ErrUnknownRoot = errors.New("unknown item")

// Item returns a single item by ID, or nil if not found.
func (r *CoreResolver) Item(ctx context.Context, id string) (*item.Item, error) {
	b, err := r.Core.Get(id)
	if err == itemcore.ErrNotFound {
		return nil, nil
	}
	return b, err
}

// Items returns a filtered, sorted list of items.
func (r *CoreResolver) Items(ctx context.Context, filter *model.ItemFilter) ([]*item.Item, error) {
	result, _, err := r.filtered(filter)
	if err != nil {
		return nil, err
	}
	r.sortItems(result)
	return result, nil
}

// ItemIDs returns the IDs of the items Items would return. With a search
// text they come in relevance order (Bleve hits, then substring hits);
// without one they come in the order Items uses.
func (r *CoreResolver) ItemIDs(ctx context.Context, filter *model.ItemFilter) ([]string, error) {
	result, searched, err := r.filtered(filter)
	if err != nil {
		return nil, err
	}
	if !searched {
		r.sortItems(result)
	}
	ids := make([]string, len(result))
	for i, b := range result {
		ids[i] = b.ID
	}
	return ids, nil
}

// filtered returns the items matching filter, unsorted. searched reports
// that filter.Search was set, so the order is the search relevance order.
func (r *CoreResolver) filtered(filter *model.ItemFilter) (items []*item.Item, searched bool, err error) {
	if filter != nil && filter.DescendantsOf != nil && *filter.DescendantsOf != "" {
		if _, ok := r.Core.NormalizeID(*filter.DescendantsOf); !ok {
			return nil, false, fmt.Errorf("descendantsOf: %w %q", ErrUnknownRoot, *filter.DescendantsOf)
		}
	}
	if filter != nil && filter.Search != nil && *filter.Search != "" {
		items, err = r.Core.Search(*filter.Search)
		if err != nil {
			return nil, false, err
		}
		searched = true
	} else {
		items = r.Core.All()
	}
	return ApplyFilter(items, filter, r.Core), searched, nil
}

// sortItems sorts using the same logic as CLI and TUI.
func (r *CoreResolver) sortItems(items []*item.Item) {
	cfg := r.Core.Config()
	item.SortByStatusPriorityAndType(items, cfg.StatusNames(), cfg.PriorityNames(), cfg.TypeNames())
}

// ProjectName returns the configured project name.
func (r *CoreResolver) ProjectName(ctx context.Context) (string, error) {
	cfg := r.Core.Config()
	if cfg == nil {
		return "", nil
	}
	return cfg.GetProjectName(), nil
}

// MainBranch returns the current branch of the main repository.
func (r *CoreResolver) MainBranch(ctx context.Context, projectRoot string) (string, error) {
	if branch, ok := gitutil.CurrentBranch(projectRoot); ok {
		return branch, nil
	}
	return "main", nil
}
