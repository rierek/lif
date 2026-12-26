package itemgraph

import (
	"errors"
	"fmt"
	"slices"
	"sync/atomic"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
	"github.com/rierek/lif/pkg/waves"
)

// CoreResolver implements the core item GraphQL operations (CRUD, relationships,
// filtering). It depends only on itemcore.Core and has no UI-specific dependencies
// (agents, worktrees, terminals, etc.).
//
// CLI commands use CoreResolver directly. The serve command's full GraphQL resolver
// embeds CoreResolver and adds UI-specific operations on top.
type CoreResolver struct {
	Core *itemcore.Core
	// BeforeMutation runs the gates; nil: none. ran is true when a gate task started:
	// that task may have written the item. A non-nil error aborts the write unchanged.
	BeforeMutation func(Mutation) (ran bool, err error)
	// AfterMutation runs the after hooks; nil: none. ran is true when a hook task started.
	AfterMutation func(Mutation) (ran bool)
	hooksRan      atomic.Bool // set when a hook task ran through this resolver
}

// requireETag returns ETagRequiredError when require_if_match is enabled and
// no etag was provided.
func (r *CoreResolver) requireETag(ifMatch *string) error {
	cfg := r.Core.Config()
	if cfg != nil && cfg.Items.RequireIfMatch && (ifMatch == nil || *ifMatch == "") {
		return &itemcore.ETagRequiredError{}
	}
	return nil
}

// validateETag checks an update of b, the item as it was read, before it is
// made: that require_if_match is met, and that a given ifMatch still names what
// backs the item.
func (r *CoreResolver) validateETag(b *item.Item, ifMatch *string) error {
	if err := r.requireETag(ifMatch); err != nil {
		return err
	}
	if ifMatch != nil && *ifMatch != "" {
		return r.Core.CheckIfMatch(b, *ifMatch)
	}
	return nil
}

// cycleError words the refusal of a link that would close cycle. what names
// the refused change and ends in "would create cycle". A cycle over blocking
// and parent links carries a note, because its path shows no cycle to a reader
// who does not know how the hierarchy takes part.
func cycleError(what string, cycle *itemcore.Cycle) error {
	if note := cycle.Note(); note != "" {
		return itemcore.Invalid("%s: %v (%s)", what, cycle.Path, note)
	}
	return itemcore.Invalid("%s: %v", what, cycle.Path)
}

// ValidateAndSetParent validates and sets the parent relationship.
func (r *CoreResolver) ValidateAndSetParent(b *item.Item, parentID string) error {
	if parentID == "" {
		b.Parent = ""
		return nil
	}

	// Normalise short ID to full ID
	normalizedParent, _ := r.Core.NormalizeID(parentID)

	// Validate parent type hierarchy
	if err := r.Core.ValidateParent(b, normalizedParent); err != nil {
		return err
	}

	// Check for cycles
	if cycle := r.Core.DetectCycle(b, "parent", normalizedParent); cycle != nil {
		return cycleError("setting parent would create cycle", cycle)
	}

	b.Parent = normalizedParent
	return nil
}

// ValidateTypeChange checks b, already carrying its new type, against the
// type hierarchy: its parent must allow the new type and every child must be
// allowed under it. The error names the violating item.
func (r *CoreResolver) ValidateTypeChange(b *item.Item) error {
	if err := r.Core.ValidateParent(b, b.Parent); err != nil {
		return fmt.Errorf("%s: %w", b.ID, err)
	}
	for _, link := range r.Core.FindIncomingLinks(b.ID) {
		child := link.FromItem
		if link.LinkType != "parent" || itemcore.IsValidParent(r.Core.Config(), child.Type, b.Type) {
			continue
		}
		return itemcore.Invalid("%s: %s items cannot be a child of %s items (child %s)", b.ID, child.Type, b.Type, child.ID)
	}
	return nil
}

// ValidateAndAddBlocking validates and adds blocking relationships.
func (r *CoreResolver) ValidateAndAddBlocking(b *item.Item, targetIDs []string) error {
	for _, targetID := range targetIDs {
		// Normalise short ID to full ID
		normalizedTargetID, ok := r.Core.NormalizeID(targetID)

		// Validate: cannot block itself
		if normalizedTargetID == b.ID {
			return itemcore.Invalid("item cannot block itself")
		}

		// Validate: target must exist
		if !ok {
			return itemcore.Invalid("blocking target item not found: %s", targetID)
		}

		// Check for cycles
		if cycle := r.Core.DetectCycle(b, "blocking", normalizedTargetID); cycle != nil {
			return cycleError("adding blocking relationship would create cycle", cycle)
		}
		if err := r.refuseDeclaredByOther(b, b.ID, normalizedTargetID); err != nil {
			return err
		}

		b.AddBlocking(normalizedTargetID)
	}
	return nil
}

// RemoveBlockingRelationships removes blocking relationships.
func (r *CoreResolver) RemoveBlockingRelationships(b *item.Item, targetIDs []string) {
	for _, targetID := range targetIDs {
		normalizedTargetID, _ := r.Core.NormalizeID(targetID)
		b.RemoveBlocking(normalizedTargetID)
	}
}

// ValidateAndAddBlockedBy validates and adds blocked-by relationships.
func (r *CoreResolver) ValidateAndAddBlockedBy(b *item.Item, targetIDs []string) error {
	for _, targetID := range targetIDs {
		// Normalise short ID to full ID
		normalizedTargetID, ok := r.Core.NormalizeID(targetID)

		// Validate: cannot be blocked by itself
		if normalizedTargetID == b.ID {
			return itemcore.Invalid("item cannot be blocked by itself")
		}

		// Validate: blocker must exist
		if !ok {
			return itemcore.Invalid("blocker item not found: %s", targetID)
		}

		// Check for cycles
		if cycle := r.Core.DetectCycle(b, "blocked_by", normalizedTargetID); cycle != nil {
			return cycleError("adding blocked-by relationship would create cycle", cycle)
		}
		if err := r.refuseDeclaredByOther(b, normalizedTargetID, b.ID); err != nil {
			return err
		}

		b.AddBlockedBy(normalizedTargetID)
	}
	return nil
}

// RemoveBlockedByRelationships removes blocked-by relationships.
func (r *CoreResolver) RemoveBlockedByRelationships(b *item.Item, targetIDs []string) {
	for _, targetID := range targetIDs {
		normalizedTargetID, _ := r.Core.NormalizeID(targetID)
		b.RemoveBlockedBy(normalizedTargetID)
	}
}

// refuseDeclaredByOther refuses to add the edge "blocker blocks waiting" to b,
// one of its two items, when the file of the other item already declares it:
// the edge would then be declared twice, and removing it in one place would
// leave it standing in the other. An edge b's own file declares is left alone:
// adding it again is a no-op.
func (r *CoreResolver) refuseDeclaredByOther(b *item.Item, blocker, waiting string) error {
	otherID, ownDeclares := blocker, slices.Contains(b.BlockedBy, blocker)
	if b.ID == blocker {
		otherID, ownDeclares = waiting, slices.Contains(b.Blocking, waiting)
	}
	if ownDeclares {
		return nil
	}
	other, err := r.Core.Get(otherID)
	if err != nil {
		return nil // the caller reports a missing item
	}
	if slices.Contains(other.BlockedBy, blocker) && other.ID == waiting || slices.Contains(other.Blocking, waiting) && other.ID == blocker {
		return itemcore.Invalid("%s already blocks %s", blocker, waiting)
	}
	return nil
}

// refuseExisting refuses to add the link "blocker blocks waiting" when the
// file of one of the two declares it already, and says so when the Waves board
// of their parent hides the link: the person adding it cannot see it there.
func (r *CoreResolver) refuseExisting(blocker, waiting string) error {
	from, errFrom := r.Core.Get(blocker)
	to, errTo := r.Core.Get(waiting)
	if errFrom != nil || errTo != nil {
		return nil // the caller reports a missing item
	}
	if !slices.Contains(from.Blocking, waiting) && !slices.Contains(to.BlockedBy, blocker) {
		return nil
	}
	if from.Parent == to.Parent && slices.ContainsFunc(r.wavesLayout(from.Parent).Edges, func(e waves.Edge) bool {
		return e.From == blocker && e.To == waiting && e.Hidden
	}) {
		return itemcore.Invalid("%s already blocks %s (Waves hides this link)", blocker, waiting)
	}
	return itemcore.Invalid("%s already blocks %s", blocker, waiting)
}

// removedEdges returns the ordering edges that input removes from item id.
func (r *CoreResolver) removedEdges(id string, input model.UpdateItemInput) []itemcore.BlockingEdge {
	var edges []itemcore.BlockingEdge
	for _, target := range input.RemoveBlocking {
		full, _ := r.Core.NormalizeID(target)
		edges = append(edges, itemcore.BlockingEdge{Blocker: id, Waiting: full})
	}
	for _, target := range input.RemoveBlockedBy {
		full, _ := r.Core.NormalizeID(target)
		edges = append(edges, itemcore.BlockingEdge{Blocker: full, Waiting: id})
	}
	return edges
}

// withoutRemoved is r as the checks of input on item id read the store: a
// projection without the links input removes, also those only the file of the
// other item declares. With nothing to remove or to check it is r itself.
func (r *CoreResolver) withoutRemoved(id string, input model.UpdateItemInput) *CoreResolver {
	edges := r.removedEdges(id, input)
	if len(edges) == 0 || input.Parent == nil && input.Type == nil && input.AddBlocking == nil && input.AddBlockedBy == nil {
		return r
	}
	view := &CoreResolver{Core: r.Core.Projection()}
	view.projectRemovals(id, edges, nil)
	return view
}

// projectRemovals takes edges, which item id is about to drop, out of the other
// items of the projection r reads, except from those in skip.
func (r *CoreResolver) projectRemovals(id string, edges []itemcore.BlockingEdge, skip []string) {
	for _, e := range edges {
		other := e.Waiting
		if e.Waiting == id {
			other = e.Blocker
		}
		if slices.Contains(skip, other) {
			continue
		}
		if o, err := r.Core.Get(other); err == nil {
			o.BlockedBy = slices.DeleteFunc(o.BlockedBy, func(x string) bool { return x == e.Blocker && other == e.Waiting })
			o.Blocking = slices.DeleteFunc(o.Blocking, func(x string) bool { return x == e.Waiting && other == e.Blocker })
			r.Core.Project(o)
		}
	}
}

// checkReadable refuses an update of item id that removes the edges removed
// when a file it would write cannot be read, or when a target is a short ID of
// more than one item and does not stand in the item's list as written.
func (r *CoreResolver) checkReadable(id string, removed []itemcore.BlockingEdge, skip map[string]bool) error {
	if err := r.Core.CheckReadable(id); err != nil {
		return err
	}
	for _, e := range removed {
		other := e.Waiting
		if e.Waiting == id {
			other = e.Blocker
		}
		b, err := r.Core.Get(other)
		var ambiguous *itemcore.AmbiguousIDError
		if errors.As(err, &ambiguous) {
			if own, ownErr := r.Core.Get(id); ownErr == nil {
				list := own.Blocking
				if e.Waiting == id {
					list = own.BlockedBy
				}
				if !slices.Contains(list, other) {
					return itemcore.Invalid("%w", err)
				}
			}
		}
		if skip[other] || err != nil {
			continue
		}
		// removeOtherSides writes the other item only if it declares the edge.
		if other == e.Blocker && slices.Contains(b.Blocking, e.Waiting) || other == e.Waiting && slices.Contains(b.BlockedBy, e.Blocker) {
			if err := r.Core.CheckReadable(other); err != nil {
				return err
			}
		}
	}
	return nil
}

// removeOtherSides removes edges, which item id no longer declares, from the
// file of the other item when that declares them, except from the items in
// skip. It runs after the write of id, so a failed write leaves the other file
// alone.
func (r *CoreResolver) removeOtherSides(id string, edges []itemcore.BlockingEdge, skip map[string]bool) error {
	rest := edges[:0:0]
	for _, e := range edges {
		other := e.Waiting
		if e.Waiting == id {
			other = e.Blocker
		}
		if !skip[other] {
			rest = append(rest, e)
		}
	}
	if len(rest) == 0 {
		return nil
	}
	return r.Core.RemoveBlockingEdges(rest)
}
