package itemgraph

import (
	"slices"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// ApplyFilter applies BeanFilter to a slice of items and returns filtered results.
// This is used by both the top-level items query and relationship field resolvers.
func ApplyFilter(items []*item.Item, filter *model.ItemFilter, core *itemcore.Core) []*item.Item {
	if filter == nil {
		return items
	}
	if filter.Ready != nil && *filter.Ready {
		// Ready means not blocked, so it cannot hold with isBlocked: true.
		if filter.IsBlocked != nil && *filter.IsBlocked {
			return nil
		}
		filter = withReady(filter, core.Config())
	}

	result := items

	if filter.ExcludeArchived != nil && *filter.ExcludeArchived {
		result = filterByNotArchived(result)
	}

	// Status filters
	if len(filter.Status) > 0 {
		result = filterByField(result, filter.Status, func(b *item.Item) string { return b.Status })
	}
	if len(filter.ExcludeStatus) > 0 {
		result = excludeByField(result, filter.ExcludeStatus, func(b *item.Item) string { return b.Status })
	}

	// Type filters
	if len(filter.Type) > 0 {
		result = filterByField(result, filter.Type, func(b *item.Item) string { return b.Type })
	}
	if len(filter.ExcludeType) > 0 {
		result = excludeByField(result, filter.ExcludeType, func(b *item.Item) string { return b.Type })
	}

	// Priority filters (an item without a priority counts as the sorter's default priority)
	if len(filter.Priority) > 0 || len(filter.ExcludePriority) > 0 {
		def := core.Config().Sorter().DefaultPriority()
		if len(filter.Priority) > 0 {
			result = filterByPriority(result, filter.Priority, def)
		}
		if len(filter.ExcludePriority) > 0 {
			result = excludeByPriority(result, filter.ExcludePriority, def)
		}
	}

	// Tag filters
	if len(filter.Tags) > 0 {
		result = filterByTags(result, filter.Tags)
	}
	if len(filter.ExcludeTags) > 0 {
		result = excludeByTags(result, filter.ExcludeTags)
	}

	// Parent filters
	if filter.HasParent != nil && *filter.HasParent {
		result = filterByHasParent(result)
	}
	if filter.NoParent != nil && *filter.NoParent {
		result = filterByNoParent(result)
	}
	if filter.ParentID != nil && *filter.ParentID != "" {
		result = filterByParentID(result, *filter.ParentID)
	}

	if filter.DescendantsOf != nil && *filter.DescendantsOf != "" {
		result = filterByDescendantsOf(result, *filter.DescendantsOf, core)
	}
	if len(filter.EligibleParentFor) > 0 || (filter.EligibleParentForType != nil && *filter.EligibleParentForType != "") {
		result = filterByEligibleParent(result, filter, core)
	}
	if filter.EligibleLinkFor != nil && *filter.EligibleLinkFor != "" {
		result = filterByEligibleLink(result, *filter.EligibleLinkFor, core)
	}

	// Blocking filters
	if filter.HasBlocking != nil && *filter.HasBlocking {
		result = filterByHasBlocking(result, core)
	}
	if filter.BlockingID != nil && *filter.BlockingID != "" {
		result = filterByBlockingID(result, *filter.BlockingID, core)
	}
	if filter.NoBlocking != nil && *filter.NoBlocking {
		result = filterByNoBlocking(result, core)
	}
	if filter.IsBlocked != nil {
		if *filter.IsBlocked {
			result = filterByIsBlocked(result, core)
		} else {
			result = filterByNotBlocked(result, core)
		}
	}
	if filter.IsExplicitlyBlocked != nil && *filter.IsExplicitlyBlocked {
		result = filterByIsExplicitlyBlocked(result, core)
	}
	if filter.IsImplicitlyBlocked != nil && *filter.IsImplicitlyBlocked {
		result = filterByIsImplicitlyBlocked(result, core)
	}

	// Blocked-by filters (for direct blocked_by field)
	if filter.HasBlockedBy != nil && *filter.HasBlockedBy {
		result = filterByHasBlockedBy(result)
	}
	if filter.BlockedByID != nil && *filter.BlockedByID != "" {
		result = filterByBlockedByID(result, *filter.BlockedByID)
	}
	if filter.NoBlockedBy != nil && *filter.NoBlockedBy {
		result = filterByNoBlockedBy(result)
	}

	// Implicit status filter
	if filter.ExcludeImplicitTerminal != nil && *filter.ExcludeImplicitTerminal {
		result = filterByNoImplicitTerminal(result, core)
	}

	return result
}

// withReady returns a copy of filter that also expresses "ready" (ApplyReadyFilter). The copy keeps the caller's filter, and the
// slices ApplyReadyFilter appends to, as they were.
func withReady(filter *model.ItemFilter, cfg *config.Config) *model.ItemFilter {
	f := *filter
	f.ExcludeStatus = slices.Clone(f.ExcludeStatus)
	f.ExcludeType = slices.Clone(f.ExcludeType)
	ApplyReadyFilter(&f, cfg)
	return &f
}

// ApplyReadyFilter mutates filter in place to express "--ready": not
// blocked, excludes in-progress/draft plus every configured archive status
// (default: completed/scrapped, but any custom status marked `archive:
// true` is picked up too -- a hardcoded literal list would silently treat
// a future archive-flagged status, e.g. a project-defined "po-review", as
// still ready), excludes items with implicit terminal status from a
// scrapped/completed ancestor, and excludes every container type (a type on
// rank 1 through config.MaxContainerRank: milestone, epic and feature by
// default, whatever the configuration puts there otherwise), because ready
// work is leaf work. It mutates an already partially-built
// *model.ItemFilter (e.g. one that already carries --type/--status flags)
// rather than constructing a fresh one, so callers keep whatever filters
// they set beforehand.
func ApplyReadyFilter(filter *model.ItemFilter, cfg *config.Config) {
	isBlocked := false
	excludeImplicitTerminal := true
	filter.IsBlocked = &isBlocked
	filter.ExcludeStatus = append(filter.ExcludeStatus, config.StatusInProgress, "draft")
	for _, s := range cfg.StatusList() {
		if s.Archive {
			filter.ExcludeStatus = append(filter.ExcludeStatus, s.Name)
		}
	}
	filter.ExcludeType = append(filter.ExcludeType, cfg.ContainerTypeNames()...)
	filter.ExcludeImplicitTerminal = &excludeImplicitTerminal
}

// filterByField filters items to include only those where getter returns a value in values (OR logic).
func filterByField(items []*item.Item, values []string, getter func(*item.Item) string) []*item.Item {
	valueSet := make(map[string]bool, len(values))
	for _, v := range values {
		valueSet[v] = true
	}

	var result []*item.Item
	for _, b := range items {
		if valueSet[getter(b)] {
			result = append(result, b)
		}
	}
	return result
}

// excludeByField filters items to exclude those where getter returns a value in values.
func excludeByField(items []*item.Item, values []string, getter func(*item.Item) string) []*item.Item {
	valueSet := make(map[string]bool, len(values))
	for _, v := range values {
		valueSet[v] = true
	}

	var result []*item.Item
	for _, b := range items {
		if !valueSet[getter(b)] {
			result = append(result, b)
		}
	}
	return result
}

// filterByPriority filters items to include only those with matching priorities (OR logic).
// An item without a priority matches as def, the sorter's default priority.
func filterByPriority(items []*item.Item, priorities []string, def string) []*item.Item {
	prioritySet := make(map[string]bool, len(priorities))
	for _, p := range priorities {
		prioritySet[p] = true
	}

	var result []*item.Item
	for _, b := range items {
		priority := b.Priority
		if priority == "" {
			priority = def
		}
		if prioritySet[priority] {
			result = append(result, b)
		}
	}
	return result
}

// excludeByPriority filters items to exclude those with matching priorities.
// An item without a priority matches as def, the sorter's default priority.
func excludeByPriority(items []*item.Item, priorities []string, def string) []*item.Item {
	prioritySet := make(map[string]bool, len(priorities))
	for _, p := range priorities {
		prioritySet[p] = true
	}

	var result []*item.Item
	for _, b := range items {
		priority := b.Priority
		if priority == "" {
			priority = def
		}
		if !prioritySet[priority] {
			result = append(result, b)
		}
	}
	return result
}

// filterByTags filters items to include only those with any of the given tags (OR logic).
func filterByTags(items []*item.Item, tags []string) []*item.Item {
	tagSet := make(map[string]bool, len(tags))
	for _, t := range tags {
		tagSet[t] = true
	}

	var result []*item.Item
	for _, b := range items {
		for _, t := range b.Tags {
			if tagSet[t] {
				result = append(result, b)
				break
			}
		}
	}
	return result
}

// excludeByTags filters items to exclude those with any of the given tags.
func excludeByTags(items []*item.Item, tags []string) []*item.Item {
	tagSet := make(map[string]bool, len(tags))
	for _, t := range tags {
		tagSet[t] = true
	}

	var result []*item.Item
outer:
	for _, b := range items {
		for _, t := range b.Tags {
			if tagSet[t] {
				continue outer
			}
		}
		result = append(result, b)
	}
	return result
}

// filterByHasParent filters items to include only those with a parent.
func filterByHasParent(items []*item.Item) []*item.Item {
	var result []*item.Item
	for _, b := range items {
		if b.Parent != "" {
			result = append(result, b)
		}
	}
	return result
}

// filterByNoParent filters items to include only those without a parent.
func filterByNoParent(items []*item.Item) []*item.Item {
	var result []*item.Item
	for _, b := range items {
		if b.Parent == "" {
			result = append(result, b)
		}
	}
	return result
}

// filterByParentID filters items with specific parent ID.
func filterByParentID(items []*item.Item, parentID string) []*item.Item {
	var result []*item.Item
	for _, b := range items {
		if b.Parent == parentID {
			result = append(result, b)
		}
	}
	return result
}

// filterByDescendantsOf keeps the items below rootID in the parent tree
// (children, grandchildren, ...), not rootID itself. rootID may be a short ID;
// an unknown root selects nothing.
func filterByDescendantsOf(items []*item.Item, rootID string, core *itemcore.Core) []*item.Item {
	root, ok := core.NormalizeID(rootID)
	if !ok {
		return nil
	}
	var result []*item.Item
	for _, b := range items {
		if core.IsDescendantOf(b.ID, root) {
			result = append(result, b)
		}
	}
	return result
}

// filterByEligibleParent keeps the items that may become the parent of every
// item in filter.EligibleParentFor (short IDs allowed) and of a new item of
// type filter.EligibleParentForType; the rule is itemcore's ParentRule. An
// unknown item selects nothing.
func filterByEligibleParent(items []*item.Item, filter *model.ItemFilter, core *itemcore.Core) []*item.Item {
	ids := make([]string, 0, len(filter.EligibleParentFor))
	types := make([]string, 0, len(filter.EligibleParentFor)+1)
	for _, raw := range filter.EligibleParentFor {
		id, ok := core.NormalizeID(raw)
		if !ok {
			return nil
		}
		b, err := core.Get(id)
		if err != nil {
			return nil
		}
		ids = append(ids, id)
		types = append(types, b.Type)
	}
	if filter.EligibleParentForType != nil && *filter.EligibleParentForType != "" {
		types = append(types, *filter.EligibleParentForType)
	}
	rule := core.ParentRule(ids, types)
	var result []*item.Item
	for _, b := range items {
		if rule.Allows(b) {
			result = append(result, b)
		}
	}
	return result
}

// filterByEligibleLink keeps the items that may be a link target of itemID
// (short ID allowed); the rule is itemcore's LinkRule. An unknown item selects
// nothing.
func filterByEligibleLink(items []*item.Item, itemID string, core *itemcore.Core) []*item.Item {
	id, ok := core.NormalizeID(itemID)
	if !ok {
		return nil
	}
	rule := core.LinkRule(id)
	var result []*item.Item
	for _, b := range items {
		if rule.Allows(b) {
			result = append(result, b)
		}
	}
	return result
}

// filterByHasBlocking filters items that actively block another item: the
// item is not completed/scrapped and another item lists it in blocked_by or
// it lists another item in blocking (same rule as isBlocked).
func filterByHasBlocking(items []*item.Item, core *itemcore.Core) []*item.Item {
	blocking := core.ActiveBlocking()
	var result []*item.Item
	for _, b := range items {
		if len(blocking[b.ID]) > 0 {
			result = append(result, b)
		}
	}
	return result
}

// filterByBlockingID filters items that actively block the item targetID
// (short IDs allowed), in either link direction.
func filterByBlockingID(items []*item.Item, targetID string, core *itemcore.Core) []*item.Item {
	if id, ok := core.NormalizeID(targetID); ok {
		targetID = id
	}
	blocking := core.ActiveBlocking()
	var result []*item.Item
	for _, b := range items {
		if blocking[b.ID][targetID] {
			result = append(result, b)
		}
	}
	return result
}

// filterByNoBlocking filters items that actively block no item.
func filterByNoBlocking(items []*item.Item, core *itemcore.Core) []*item.Item {
	blocking := core.ActiveBlocking()
	var result []*item.Item
	for _, b := range items {
		if len(blocking[b.ID]) == 0 {
			result = append(result, b)
		}
	}
	return result
}

// filterByIsBlocked filters items that are blocked by others.
// An item is considered blocked only if it has active (non-completed, non-scrapped) blockers.
func filterByIsBlocked(items []*item.Item, core *itemcore.Core) []*item.Item {
	blocked := core.BlockedIDs()
	var result []*item.Item
	for _, b := range items {
		if blocked[b.ID] {
			result = append(result, b)
		}
	}
	return result
}

// filterByIsExplicitlyBlocked filters items that have direct active blockers.
func filterByIsExplicitlyBlocked(items []*item.Item, core *itemcore.Core) []*item.Item {
	var result []*item.Item
	for _, b := range items {
		if core.IsExplicitlyBlocked(b.ID) {
			result = append(result, b)
		}
	}
	return result
}

// filterByIsImplicitlyBlocked filters items where an ancestor is blocked.
func filterByIsImplicitlyBlocked(items []*item.Item, core *itemcore.Core) []*item.Item {
	var result []*item.Item
	for _, b := range items {
		if core.IsImplicitlyBlocked(b.ID) {
			result = append(result, b)
		}
	}
	return result
}

// filterByNotBlocked filters items that are NOT blocked by others.
// An item is considered not blocked if it has no active (non-completed, non-scrapped) blockers.
func filterByNotBlocked(items []*item.Item, core *itemcore.Core) []*item.Item {
	blocked := core.BlockedIDs()
	var result []*item.Item
	for _, b := range items {
		if !blocked[b.ID] {
			result = append(result, b)
		}
	}
	return result
}

// filterByHasBlockedBy filters items that have explicit blocked_by entries.
func filterByHasBlockedBy(items []*item.Item) []*item.Item {
	var result []*item.Item
	for _, b := range items {
		if len(b.BlockedBy) > 0 {
			result = append(result, b)
		}
	}
	return result
}

// filterByBlockedByID filters items that are blocked by a specific item ID (via blocked_by field).
func filterByBlockedByID(items []*item.Item, blockerID string) []*item.Item {
	var result []*item.Item
	for _, b := range items {
		for _, blocker := range b.BlockedBy {
			if blocker == blockerID {
				result = append(result, b)
				break
			}
		}
	}
	return result
}

// filterByNoBlockedBy filters items that have no explicit blocked_by entries.
func filterByNoBlockedBy(items []*item.Item) []*item.Item {
	var result []*item.Item
	for _, b := range items {
		if len(b.BlockedBy) == 0 {
			result = append(result, b)
		}
	}
	return result
}

// filterByNotArchived excludes the items of the archive directory.
func filterByNotArchived(items []*item.Item) []*item.Item {
	var result []*item.Item
	for _, b := range items {
		if !itemcore.IsArchivedPath(b.Path) {
			result = append(result, b)
		}
	}
	return result
}

// filterByNoImplicitTerminal excludes items that inherit a terminal status
// (scrapped or completed) from an ancestor.
func filterByNoImplicitTerminal(items []*item.Item, core *itemcore.Core) []*item.Item {
	var result []*item.Item
	for _, b := range items {
		status, _ := core.ImplicitStatus(b.ID)
		if status == "" {
			result = append(result, b)
		}
	}
	return result
}
