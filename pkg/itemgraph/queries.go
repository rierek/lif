package itemgraph

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/rierek/lif/internal/gitutil"
	"github.com/rierek/lif/pkg/integrity"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
	"github.com/rierek/lif/pkg/roadmap"
)

// ErrUnknownRoot marks a descendantsOf, eligibleParentFor or eligibleLinkFor
// filter that names an item that does not exist.
var ErrUnknownRoot = errors.New("unknown item")

// Item returns a single item by ID, or nil if not found.
func (r *CoreResolver) Item(ctx context.Context, id string) (*item.Item, error) {
	b, err := r.Core.Get(id)
	if errors.Is(err, itemcore.ErrNotFound) {
		return nil, nil
	}
	return b, err
}

// ExtraKeys lists every extra key name carried by at least one item, archived
// items included, ordered by the number of items carrying it, then by name.
func (r *CoreResolver) ExtraKeys(ctx context.Context) ([]*model.ExtraKeyUse, error) {
	counts := map[string]int{}
	for _, b := range r.Core.All() {
		for name := range b.Extra {
			counts[name]++
		}
	}
	uses := make([]*model.ExtraKeyUse, 0, len(counts))
	for name, count := range counts {
		uses = append(uses, &model.ExtraKeyUse{Name: name, Count: count})
	}
	slices.SortFunc(uses, func(a, b *model.ExtraKeyUse) int {
		return cmp.Or(cmp.Compare(b.Count, a.Count), strings.Compare(a.Name, b.Name))
	})
	return uses, nil
}

// Items returns a filtered, sorted list of items.
func (r *CoreResolver) Items(ctx context.Context, filter *model.ItemFilter) ([]*item.Item, error) {
	result, searched, err := r.filtered(filter)
	if err != nil {
		return nil, err
	}
	r.sortItems(result)
	if searched {
		r.Core.HoistID(result, *filter.Search)
	}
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

// searchOf returns the search text of filter and the places it is looked for
// in. Without a text the places mean nothing.
func searchOf(filter *model.ItemFilter) (text string, in itemcore.SearchFields) {
	if filter == nil || filter.Search == nil || *filter.Search == "" {
		return "", 0
	}
	for _, field := range filter.SearchIn {
		switch field {
		case model.SearchFieldTitle:
			in |= itemcore.SearchTitle
		case model.SearchFieldBody:
			in |= itemcore.SearchBody
		case model.SearchFieldMeta:
			in |= itemcore.SearchMeta
		}
	}
	return *filter.Search, in.Normalize()
}

// ItemCounts returns for each filter the number of items ItemIDs would list,
// in the order of filters; nil for a filter that cannot be answered. Filters
// are counted search by search (text and places), so the items are read and
// each search runs once, and only one list of them is held at a time.
func (r *CoreResolver) ItemCounts(filters []*model.ItemFilter) []*int {
	type search struct {
		text string
		in   itemcore.SearchFields
	}
	bySearch := map[search][]int{}
	for i, filter := range filters {
		if r.checkFilter(filter) != nil {
			continue
		}
		var key search
		key.text, key.in = searchOf(filter)
		bySearch[key] = append(bySearch[key], i)
	}
	counts := make([]*int, len(filters))
	for key, of := range bySearch {
		var items []*item.Item
		if key.text == "" {
			items = r.Core.All()
		} else {
			found, err := r.Core.SearchIn(key.text, key.in)
			if err != nil {
				continue
			}
			items = found
		}
		// ApplyFilter only reads the items, so one list serves every filter.
		for _, i := range of {
			n := len(ApplyFilter(items, filters[i], r.Core))
			counts[i] = &n
		}
	}
	return counts
}

// filtered returns the items matching filter, unsorted. searched reports
// that filter.Search was set, so the order is the search relevance order.
func (r *CoreResolver) filtered(filter *model.ItemFilter) (items []*item.Item, searched bool, err error) {
	if filter != nil {
		if err := r.checkFilter(filter); err != nil {
			return nil, false, err
		}
	}
	if text, in := searchOf(filter); text != "" {
		items, err = r.Core.SearchIn(text, in)
		if err != nil {
			return nil, false, err
		}
		searched = true
	} else {
		items = r.Core.All()
	}
	return ApplyFilter(items, filter, r.Core), searched, nil
}

// MaxSearchBytes is the longest search text a filter may carry: the cost of a
// search grows with the number of its words.
const MaxSearchBytes = 1024

// checkFilter answers an error for a search text over MaxSearchBytes, and one
// naming the field and the ID for the first item ID in filter that does not
// exist.
func (r *CoreResolver) checkFilter(filter *model.ItemFilter) error {
	if filter != nil && filter.Search != nil && len(*filter.Search) > MaxSearchBytes {
		return fmt.Errorf("search text has %d bytes; the limit is %d", len(*filter.Search), MaxSearchBytes)
	}
	known := func(field, id string) error {
		if id == "" {
			return nil
		}
		if _, ok := r.Core.NormalizeID(id); !ok {
			return fmt.Errorf("%s: %w %q", field, ErrUnknownRoot, id)
		}
		return nil
	}
	if filter.DescendantsOf != nil {
		if err := known("descendantsOf", *filter.DescendantsOf); err != nil {
			return err
		}
	}
	for _, id := range filter.EligibleParentFor {
		if id == "" {
			return fmt.Errorf("eligibleParentFor: %w %q", ErrUnknownRoot, id)
		}
		if err := known("eligibleParentFor", id); err != nil {
			return err
		}
	}
	if filter.EligibleLinkFor != nil {
		return known("eligibleLinkFor", *filter.EligibleLinkFor)
	}
	return nil
}

// sortItems sorts using the same logic as CLI and TUI.
func (r *CoreResolver) sortItems(items []*item.Item) {
	cfg := r.Core.Config()
	cfg.Sorter().Sort(items, item.SortDefault, false)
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

// Progress returns the progress of every item that holds work (see
// roadmap.ContainerProgress), from one read of the store.
func (r *CoreResolver) Progress() []*roadmap.Progress {
	return roadmap.ContainerProgress(r.validationConfig(), r.Core.All())
}

// Integrity runs the rules of `lif check` on the store (see integrity.Check),
// with commit hashes looked up in the repository of the configuration file. A
// project that keeps a clone of its own below it (code in repo/) records the
// commits of that clone, which this repository does not hold.
func (r *CoreResolver) Integrity() *integrity.Report {
	cfg := r.validationConfig()
	repo := cfg.ConfigDir()
	if gitutil.HoldsClone(repo) {
		repo = ""
	}
	report := integrity.Check(r.Core, cfg, repo)
	return &report
}
