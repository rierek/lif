package itemgraph

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"reflect"
	"slices"
	"sort"
	"time"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// CreateItem creates a new item from the given input.
func (r *CoreResolver) CreateItem(ctx context.Context, input model.CreateItemInput, opts ...itemcore.UpdateOption) (*item.Item, error) {
	if err := r.ValidateCreateInput(input); err != nil {
		return nil, err
	}

	b := &item.Item{
		Slug:     item.Slugify(input.Title),
		Title:    input.Title,
		Type:     "task", // default
		Blocking: []string{},
	}

	// Optional fields with defaults documented in schema
	if input.Type != nil {
		b.Type = *input.Type
	}
	b.Status = r.Core.Config().GetDefaultStatus()
	if input.Status != nil {
		b.Status = *input.Status
	}
	if input.Priority != nil {
		b.Priority = *input.Priority
	}
	if input.Body != nil {
		b.Body = *input.Body
	}
	if len(input.Tags) > 0 {
		b.Tags = input.Tags
	}
	opts = withInputExtras(input.SetExtra, nil, opts)

	// Handle parent (with validation)
	if input.Parent != nil && *input.Parent != "" {
		// Normalise short ID to full ID
		parentID, _ := r.Core.NormalizeID(*input.Parent)
		if err := r.Core.ValidateParent(b, parentID); err != nil {
			return nil, err
		}
		b.Parent = parentID
	}

	// Handle blocking (with validation)
	if len(input.Blocking) > 0 {
		// Normalise short IDs to full IDs
		normalizedBlocking := make([]string, len(input.Blocking))
		for i, id := range input.Blocking {
			var ok bool
			normalizedBlocking[i], ok = r.Core.NormalizeID(id)
			if !ok {
				return nil, itemcore.Invalid("target item not found: %s", id)
			}
		}
		b.Blocking = normalizedBlocking
	}

	// Handle blocked_by (with cycle validation)
	if len(input.BlockedBy) > 0 {
		// Normalise short IDs to full IDs
		normalizedBlockedBy := make([]string, len(input.BlockedBy))
		for i, id := range input.BlockedBy {
			var ok bool
			normalizedBlockedBy[i], ok = r.Core.NormalizeID(id)
			if !ok {
				return nil, itemcore.Invalid("blocker item not found: %s", id)
			}
		}
		// Check for cycles with blocking relationships
		// (new item being blocked_by X means X→newItem, check if newItem→X exists via blocking)
		for _, blockerID := range normalizedBlockedBy {
			for _, blockingID := range b.Blocking {
				if blockerID == blockingID {
					return nil, itemcore.Invalid("would create cycle: new item both blocks and is blocked by %s", blockerID)
				}
			}
		}
		b.BlockedBy = normalizedBlockedBy
	}

	// Handle custom prefix - pre-generate ID if prefix is provided
	if input.Prefix != nil && *input.Prefix != "" {
		id, err := r.Core.NewID(*input.Prefix)
		if err != nil {
			return nil, err
		}
		b.ID = id
	}

	// A new item has no links pointing at it yet, so a cycle can only close
	// through a link of its own: it blocks X and X leads back to one of its
	// blockers. Its parent link is not tried on its own: a cycle that runs over
	// that link alone was already in the store, through the parent.
	for _, blocked := range b.Blocking {
		if cycle := r.Core.DetectCycle(b, "blocking", blocked); cycle != nil {
			return nil, cycleError("would create cycle", cycle)
		}
	}
	for _, blocker := range b.BlockedBy {
		if cycle := r.Core.DetectCycle(b, "blocked_by", blocker); cycle != nil {
			return nil, cycleError("would create cycle", cycle)
		}
	}

	if err := r.Core.Create(b, opts...); err != nil {
		return nil, err
	}

	ran := r.after(Mutation{Event: "created", Item: b.Clone(), Changed: ChangedFields(nil, b)})

	return r.refreshed(b, ran), nil
}

// UpdateItem updates an existing item.
func (r *CoreResolver) UpdateItem(ctx context.Context, id string, input model.UpdateItemInput, opts ...itemcore.UpdateOption) (*item.Item, error) {
	return r.updateItemIn(ctx, id, input, nil, opts...)
}

// updateItemIn is UpdateItem for a change that is part of a batch. A link
// removed by input is also removed from the file of the other item, except
// from the items in skip: they have a change of their own in the batch, which
// carries the removal (see UpdateItems).
func (r *CoreResolver) updateItemIn(ctx context.Context, id string, input model.UpdateItemInput, skip map[string]bool, opts ...itemcore.UpdateOption) (*item.Item, error) {
	return r.retryStale(id, input.IfMatch, func() (*item.Item, error) { return r.updateItem(ctx, id, input, skip, opts...) })
}

// pendingUpdate is an update with all of its input applied and nothing
// written: prev is the stored item, b the item as the write would leave it.
type pendingUpdate struct {
	prev, b *item.Item
	reslug  bool // the title changed and the slug followed it: rename after the write
}

// applyUpdate applies input to a copy of the stored item and validates the
// result: the title and body rules, parent, type change, and the blocking and
// blocked-by links. It writes nothing and runs no gate. updateItem writes the
// result; the batch write checks every change with it before the first write,
// so both judge a change by the same rules.
func (r *CoreResolver) applyUpdate(id string, input model.UpdateItemInput) (*pendingUpdate, error) {
	b, err := r.Core.Get(id)
	if err != nil {
		return nil, err
	}
	prev := b.Clone()
	oldType := b.Type

	if err := r.validateUpdateInput(input); err != nil {
		return nil, err
	}

	// Validate body and bodyMod are mutually exclusive
	if input.Body != nil && input.BodyMod != nil {
		return nil, itemcore.Invalid("cannot specify both body and bodyMod")
	}

	// Validate tags and addTags/removeTags are mutually exclusive
	if input.Tags != nil && (input.AddTags != nil || input.RemoveTags != nil) {
		return nil, itemcore.Invalid("cannot specify both tags and addTags/removeTags")
	}

	// Update fields if provided
	// A slug still equal to the old title's slug was derived, not hand-set
	// (lif rename --slug), so it follows the title. Capture before overwrite.
	reslug := false
	if input.Title != nil && *input.Title != b.Title {
		reslug = b.Slug == item.Slugify(b.Title) && r.Core.WorktreeForItem(b.ID) == ""
		b.Title = *input.Title
	}
	if input.Status != nil {
		b.Status = *input.Status
	}
	if input.Type != nil {
		b.Type = *input.Type
	}
	if input.Priority != nil {
		b.Priority = *input.Priority
	}
	if input.Order != nil {
		b.Order = *input.Order
	}
	if input.Body != nil {
		b.Body = *input.Body
	} else if input.BodyMod != nil {
		// Apply body modifications
		workingBody := b.Body

		// Apply replacements sequentially
		if input.BodyMod.Replace != nil {
			for i, replaceOp := range input.BodyMod.Replace {
				newBody, err := item.ReplaceOnce(workingBody, replaceOp.Old, replaceOp.New)
				if err != nil {
					return nil, itemcore.Invalid("replacement %d failed: %w", i, err)
				}
				workingBody = newBody
			}
		}

		// Apply append if provided
		if input.BodyMod.Append != nil && *input.BodyMod.Append != "" {
			workingBody = item.AppendWithSeparator(workingBody, *input.BodyMod.Append)
		}

		b.Body = workingBody
	}
	// The size limit applies to the body that is about to be written, not to
	// the input: bodyMod appends to what is already stored, so only the grown
	// result shows the true size. An item whose body this update does not touch
	// stays editable even if it was written before the limit existed.
	if input.Body != nil || input.BodyMod != nil {
		if err := ValidateBody(b.Body); err != nil {
			return nil, err
		}
	}
	// Handle tags
	if input.Tags != nil {
		b.Tags = input.Tags
	} else if input.AddTags != nil || input.RemoveTags != nil {
		// Build a set of current tags
		tagSet := make(map[string]bool)
		for _, tag := range b.Tags {
			tagSet[tag] = true
		}

		// Add new tags
		if input.AddTags != nil {
			for _, tag := range input.AddTags {
				tagSet[tag] = true
			}
		}

		// Remove tags
		if input.RemoveTags != nil {
			for _, tag := range input.RemoveTags {
				// Any case: a hand-edited file may carry the tag in capitals.
				want := item.NormalizeTag(tag)
				for have := range tagSet {
					if item.NormalizeTag(have) == want {
						delete(tagSet, have)
					}
				}
			}
		}

		// Convert back to slice. Map iteration order is random, so sort:
		// without this every tag write can reshuffle the tags: list in the
		// file, which produces diff noise and makes any assertion on the
		// written order flaky.
		newTags := make([]string, 0, len(tagSet))
		for tag := range tagSet {
			newTags = append(newTags, tag)
		}
		sort.Strings(newTags)
		b.Tags = newTags
	}

	// The links are removed before anything is checked, and the checks judge the
	// store without them, so one write can turn a link around.
	r.RemoveBlockingRelationships(b, input.RemoveBlocking)
	r.RemoveBlockedByRelationships(b, input.RemoveBlockedBy)
	check := r.withoutRemoved(b.ID, input)

	// Handle parent relationship
	if input.Parent != nil {
		if err := check.ValidateAndSetParent(b, *input.Parent); err != nil {
			return nil, err
		}
	}

	// A type change re-checks the existing hierarchy: the parent only gets
	// validated above when it changes, and children never.
	if b.Type != oldType {
		if err := check.ValidateTypeChange(b); err != nil {
			return nil, err
		}
	}

	// Handle blocking relationships
	if input.AddBlocking != nil {
		if err := check.ValidateAndAddBlocking(b, input.AddBlocking); err != nil {
			return nil, err
		}
	}

	// Handle blocked-by relationships
	if input.AddBlockedBy != nil {
		if err := check.ValidateAndAddBlockedBy(b, input.AddBlockedBy); err != nil {
			return nil, err
		}
	}

	return &pendingUpdate{prev: prev, b: b, reslug: reslug}, nil
}

func (r *CoreResolver) updateItem(ctx context.Context, id string, input model.UpdateItemInput, skip map[string]bool, opts ...itemcore.UpdateOption) (*item.Item, error) {
	if input.Archived != nil {
		return r.moveItem(id, input)
	}
	p, err := r.applyUpdate(id, input)
	if err != nil {
		return nil, err
	}
	return r.writeUpdate(p.prev, p.b, input.IfMatch, r.removedEdges(p.b.ID, input), skip, p.reslug, withInputExtras(input.SetExtra, input.UnsetExtra, opts))
}

// moveItem is updateItem for a change with archived: the file moves into or out
// of the archive, unchanged, so no gate runs.
func (r *CoreResolver) moveItem(id string, input model.UpdateItemInput) (*item.Item, error) {
	if err := r.checkMoveInput(input); err != nil {
		return nil, err
	}
	move := r.Core.Unarchive
	if *input.Archived {
		move = r.Core.Archive
	}
	if err := move(id, input.IfMatch); err != nil {
		return nil, err
	}
	return r.Core.Get(id)
}

// checkMoveInput holds what a change with archived needs of its input.
func (r *CoreResolver) checkMoveInput(input model.UpdateItemInput) error {
	rest := input
	rest.Archived, rest.IfMatch = nil, nil
	if !reflect.ValueOf(rest).IsZero() {
		return itemcore.Invalid("archived goes alone: remove the other fields from the update")
	}
	return r.requireETag(input.IfMatch)
}

// checkMove judges a change with archived like moveItem, short of the move.
func (r *CoreResolver) checkMove(id string, input model.UpdateItemInput) error {
	if err := r.checkMoveInput(input); err != nil {
		return err
	}
	b, err := r.Core.Get(id)
	if err != nil || itemcore.IsArchivedPath(b.Path) == *input.Archived {
		return err
	}
	if err := r.Core.CheckArchive(b.ID, *input.Archived); err != nil {
		return err
	}
	return r.validateETag(b, input.IfMatch)
}

// writeUpdate is the one write of an update that takes prev to b, for
// updateItem, setParent and the four link mutations, so that all of them run
// the same gates and hooks: gate, write under ifMatch, the slug rename when
// reslug, removal of removed from the files of the other items (except those
// in skip), after hooks.
func (r *CoreResolver) writeUpdate(prev, b *item.Item, ifMatch *string, removed []itemcore.BlockingEdge, skip map[string]bool, reslug bool, opts []itemcore.UpdateOption) (*item.Item, error) {
	// Refused before the gate tasks and before the first of several writes: a
	// file this update writes cannot be read.
	if err := r.checkReadable(b.ID, removed, skip); err != nil {
		return nil, err
	}
	// All input is applied and nothing is written yet: the gate point.
	gateRan, err := r.gate(prev, b, ifMatch, opts)
	if err != nil {
		return nil, err
	}

	// ETag validation now happens inside Update() under write lock.
	// If the item is linked to a worktree, Core auto-routes the write there.
	if err := r.Core.Update(b, ifMatch, opts...); err != nil {
		// A gate task that wrote its own item fails the write for good: a retry
		// would run it, and let it write, again. A write of this process is not
		// the task's, so that one is retried, gates included.
		var mismatch *itemcore.ETagMismatchError
		if gateRan && errors.As(err, &mismatch) && r.Core.WrittenElsewhere(prev) {
			mismatch.Implicit = false
		}
		return nil, err
	}

	// The link is gone from this item's file; remove it from the other file
	// that declares it, in the same call.
	edgeErr := r.removeOtherSides(b.ID, removed, skip)

	var renameErr error
	if reslug {
		renameErr = r.renameToTitleSlug(b)
	}

	// The write is on disk even when a later step failed: the after hooks fire
	// exactly once either way, and the error is returned after them.
	written := r.refreshed(b, r.afterUpdate(prev, b))
	if renameErr != nil {
		renameErr = fmt.Errorf("%s is written, but renaming its file to the new title failed: %w", b.ID, renameErr)
	}
	// A crash between the write of the item and the edit of the other file
	// leaves the link declared there; removing it again finishes the job.
	if edgeErr != nil {
		edgeErr = fmt.Errorf("%s is written, but removing its link from the other file failed: %w", b.ID, edgeErr)
	}
	if err := errors.Join(renameErr, edgeErr); err != nil {
		return written, &itemcore.PartialWriteError{Item: written, Err: err}
	}
	return written, nil
}

// withInputExtras appends the setExtra and unsetExtra of an input to opts as
// itemcore.WithExtraOps, so Core writes them with the other fields. The
// caller's opts stay untouched.
func withInputExtras(setExtra []*model.ExtraKeyInput, unset []string, opts []itemcore.UpdateOption) []itemcore.UpdateOption {
	if len(setExtra) == 0 && len(unset) == 0 {
		return opts
	}
	set := make(map[string]any, len(setExtra))
	for _, e := range setExtra {
		set[e.Key] = e.Value
	}
	return append(slices.Clip(opts), itemcore.WithExtraOps(set, unset))
}

// renameToTitleSlug moves the file of b, which Core.Update has written under
// its old name, to the slug of its new title, and sets b.Path and b.Slug.
func (r *CoreResolver) renameToTitleSlug(b *item.Item) error {
	// Content is written under the old name first; the rename then moves
	// that one file, so exactly one file with new content remains.
	plan, err := r.Core.PlanRenameSlug(b.ID, nil, true)
	if err != nil {
		return err
	}
	if err := r.Core.ApplyRename(plan); err != nil {
		return err
	}
	b.Path = plan.Changes[0].NewPath
	_, b.Slug = item.ParseFilename(filepath.Base(b.Path))
	return nil
}

type deleteRunKey struct{}

// WithDeleteRun returns a context for one command or one request: its deletes
// are one itemcore.DeleteRun.
func WithDeleteRun(ctx context.Context) context.Context {
	return context.WithValue(ctx, deleteRunKey{}, &itemcore.DeleteRun{})
}

// DeleteItem removes an item and its incoming links. A non-empty ifMatch that
// differs from the etag of the item file fails with an ETagMismatchError
// before any file changes.
func (r *CoreResolver) DeleteItem(ctx context.Context, id string, ifMatch *string) (bool, error) {
	if err := r.requireETag(ifMatch); err != nil {
		return false, err
	}
	run, ok := ctx.Value(deleteRunKey{}).(*itemcore.DeleteRun)
	if !ok {
		run = &itemcore.DeleteRun{}
	}
	if err := r.Core.DeleteIn(run, id, ifMatch); err != nil {
		return false, err
	}
	return true, nil
}

// TrashedItems lists the trash, newest first.
func (r *CoreResolver) TrashedItems(ctx context.Context) ([]*itemcore.TrashEntry, error) {
	entries, err := r.Core.Trashed()
	if err != nil {
		return nil, err
	}
	out := make([]*itemcore.TrashEntry, len(entries))
	for i := range entries {
		out[i] = &entries[i]
	}
	return out, nil
}

// RestoreResult is the outcome of RestoreItem: the item and the links that
// could not be put back.
type RestoreResult struct {
	Item             *item.Item
	NotRestoredLinks []*itemcore.RemovedLink
}

// RestoreItem brings a deleted item back from the trash.
func (r *CoreResolver) RestoreItem(ctx context.Context, id string) (*RestoreResult, error) {
	b, skipped, err := r.Core.Restore(id)
	if err != nil {
		return nil, err
	}
	res := &RestoreResult{Item: b, NotRestoredLinks: make([]*itemcore.RemovedLink, len(skipped))}
	for i := range skipped {
		res.NotRestoredLinks[i] = &skipped[i]
	}
	return res, nil
}

// EmptyTrash removes trashed items for good and returns how many.
func (r *CoreResolver) EmptyTrash(ctx context.Context, before *time.Time) (int, error) {
	return r.Core.EmptyTrash(before)
}

// SetParent sets or clears the parent of an item.
func (r *CoreResolver) SetParent(ctx context.Context, id string, parentID *string, ifMatch *string) (*item.Item, error) {
	return r.retryStale(id, ifMatch, func() (*item.Item, error) { return r.setParent(ctx, id, parentID, ifMatch) })
}

func (r *CoreResolver) setParent(ctx context.Context, id string, parentID *string, ifMatch *string) (*item.Item, error) {
	b, err := r.Core.Get(id)
	if err != nil {
		return nil, err
	}
	prev := b.Clone()

	newParent := ""
	if parentID != nil {
		// Normalise short ID to full ID
		newParent, _ = r.Core.NormalizeID(*parentID)
	}

	// Validate parent type hierarchy
	if newParent != "" {
		if err := r.Core.ValidateParent(b, newParent); err != nil {
			return nil, err
		}
		// Check for cycles
		if cycle := r.Core.DetectCycle(b, "parent", newParent); cycle != nil {
			return nil, cycleError("would create cycle", cycle)
		}
	}

	b.Parent = newParent
	return r.writeUpdate(prev, b, ifMatch, nil, nil, false, nil)
}

// AddBlocking adds a blocking relationship.
func (r *CoreResolver) AddBlocking(ctx context.Context, id string, targetID string, ifMatch *string) (*item.Item, error) {
	return r.retryStale(id, ifMatch, func() (*item.Item, error) { return r.addBlocking(ctx, id, targetID, ifMatch) })
}

func (r *CoreResolver) addBlocking(ctx context.Context, id string, targetID string, ifMatch *string) (*item.Item, error) {
	b, err := r.Core.Get(id)
	if err != nil {
		return nil, err
	}

	// Normalise short ID to full ID
	normalizedTargetID, ok := r.Core.NormalizeID(targetID)

	if normalizedTargetID == b.ID {
		return nil, itemcore.Invalid("item cannot block itself")
	}

	// Check target exists
	if !ok {
		return nil, itemcore.Invalid("target item not found: %s", targetID)
	}

	// Check for cycles
	if cycle := r.Core.DetectCycle(b, "blocking", normalizedTargetID); cycle != nil {
		return nil, cycleError("would create cycle", cycle)
	}
	if err := r.refuseExisting(b.ID, normalizedTargetID); err != nil {
		return nil, err
	}

	prev := b.Clone()
	b.AddBlocking(normalizedTargetID)
	return r.writeUpdate(prev, b, ifMatch, nil, nil, false, nil)
}

// RemoveBlocking removes a blocking relationship.
func (r *CoreResolver) RemoveBlocking(ctx context.Context, id string, targetID string, ifMatch *string) (*item.Item, error) {
	return r.retryStale(id, ifMatch, func() (*item.Item, error) { return r.removeBlocking(ctx, id, targetID, ifMatch) })
}

func (r *CoreResolver) removeBlocking(ctx context.Context, id string, targetID string, ifMatch *string) (*item.Item, error) {
	b, err := r.Core.Get(id)
	if err != nil {
		return nil, err
	}

	normalizedTargetID, _ := r.Core.NormalizeID(targetID)

	prev := b.Clone()
	b.RemoveBlocking(normalizedTargetID)
	return r.writeUpdate(prev, b, ifMatch, []itemcore.BlockingEdge{{Blocker: b.ID, Waiting: normalizedTargetID}}, nil, false, nil)
}

// AddBlockedBy adds a blocked-by relationship.
func (r *CoreResolver) AddBlockedBy(ctx context.Context, id string, targetID string, ifMatch *string) (*item.Item, error) {
	return r.retryStale(id, ifMatch, func() (*item.Item, error) { return r.addBlockedBy(ctx, id, targetID, ifMatch) })
}

func (r *CoreResolver) addBlockedBy(ctx context.Context, id string, targetID string, ifMatch *string) (*item.Item, error) {
	b, err := r.Core.Get(id)
	if err != nil {
		return nil, err
	}

	normalizedTargetID, ok := r.Core.NormalizeID(targetID)

	if normalizedTargetID == b.ID {
		return nil, itemcore.Invalid("item cannot be blocked by itself")
	}

	// Check target exists
	if !ok {
		return nil, itemcore.Invalid("blocker item not found: %s", targetID)
	}

	// Check for cycles
	if cycle := r.Core.DetectCycle(b, "blocked_by", normalizedTargetID); cycle != nil {
		return nil, cycleError("would create cycle", cycle)
	}
	if err := r.refuseExisting(normalizedTargetID, b.ID); err != nil {
		return nil, err
	}

	prev := b.Clone()
	b.AddBlockedBy(normalizedTargetID)
	return r.writeUpdate(prev, b, ifMatch, nil, nil, false, nil)
}

// RemoveBlockedBy removes a blocked-by relationship.
func (r *CoreResolver) RemoveBlockedBy(ctx context.Context, id string, targetID string, ifMatch *string) (*item.Item, error) {
	return r.retryStale(id, ifMatch, func() (*item.Item, error) { return r.removeBlockedBy(ctx, id, targetID, ifMatch) })
}

func (r *CoreResolver) removeBlockedBy(ctx context.Context, id string, targetID string, ifMatch *string) (*item.Item, error) {
	b, err := r.Core.Get(id)
	if err != nil {
		return nil, err
	}

	normalizedTargetID, _ := r.Core.NormalizeID(targetID)

	prev := b.Clone()
	b.RemoveBlockedBy(normalizedTargetID)
	return r.writeUpdate(prev, b, ifMatch, []itemcore.BlockingEdge{{Blocker: normalizedTargetID, Waiting: b.ID}}, nil, false, nil)
}

// ArchiveItem archives an item.
func (r *CoreResolver) ArchiveItem(ctx context.Context, id string) (bool, error) {
	if err := r.Core.Archive(id, nil); err != nil {
		return false, err
	}
	return true, nil
}

// retryStale runs write, which reads the item, applies a change and writes it.
// A write without an If-Match fails with an implicit ETagMismatchError when
// another write, of this or another process, replaced the item after it was
// read; write then runs again on the item reloaded from disk, so neither change
// is lost. A caller's own If-Match is never retried. After a hook ran, the item
// is reloaded first: the hook task may have written it through another process.
func (r *CoreResolver) retryStale(id string, ifMatch *string, write func() (*item.Item, error)) (*item.Item, error) {
	if ifMatch != nil && *ifMatch != "" {
		return write()
	}
	// ReloadItem knows full IDs only.
	if full, ok := r.Core.NormalizeID(id); ok {
		id = full
	}
	if r.hooksRan.Load() {
		if err := r.Core.ReloadItem(id); err != nil && !errors.Is(err, itemcore.ErrNotFound) {
			return nil, err
		}
	}
	for attempt := 0; ; attempt++ {
		b, err := write()
		var mismatch *itemcore.ETagMismatchError
		if !errors.As(err, &mismatch) || !mismatch.Implicit {
			return b, err
		}
		if attempt == staleRetries {
			return nil, fmt.Errorf("%s kept changing while it was written, gave up after %d attempts: %w", id, attempt+1, err)
		}
		if err := r.Core.ReloadItem(id); err != nil {
			return nil, err
		}
	}
}

// staleRetries bounds retryStale, and with it how often the gates of one write
// can run. Every failed attempt means another write succeeded in between, so it
// is also the number of concurrent writers of one item that are all sure to get
// through.
const staleRetries = 20
