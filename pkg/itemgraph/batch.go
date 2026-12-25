package itemgraph

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// MaxBatchChanges is the most changes one UpdateItems call takes.
const MaxBatchChanges = 5000

// ItemChange is one change of a batch: the item and what to do with it. The
// input carries its own IfMatch, so every item is checked against its own etag.
type ItemChange struct {
	ID    string
	Input model.UpdateItemInput
}

// BatchFailure is one change that was refused or failed, with the ID as the
// caller gave it.
type BatchFailure struct {
	ID  string
	Err error
}

// BatchError is the failure of UpdateItems. After a refused check, Failures
// lists every change that fails the check in input order, and nothing was
// written. After a failed write, Failures holds that one change, Written the
// items already written, in input order, and Skipped the IDs not written.
type BatchError struct {
	Refused  bool // the check refused the batch: nothing was written, no write ran
	Failures []BatchFailure
	Written  []*item.Item
	Skipped  []string
}

func (e *BatchError) Error() string {
	lines := make([]string, len(e.Failures))
	for i, f := range e.Failures {
		lines[i] = fmt.Sprintf("%s: %v", f.ID, f.Err)
	}
	return strings.Join(lines, "\n")
}

// Unwrap returns the first failure, so a caller that classifies an error by
// its type (a gate's block, a conflict, a policy violation) sees the cause.
func (e *BatchError) Unwrap() error { return e.Failures[0].Err }

// UpdateItems applies one change per item. It first checks every change,
// without a write and without a gate: the item exists, its ID occurs once,
// its IfMatch matches, and the parent, type, link and status-policy rules of
// UpdateItem hold for the item with the change applied. If any change fails,
// nothing is written and the error lists them all. Otherwise the changes are
// written in input order through UpdateItem, which runs the gates, and the
// first failed write stops the batch. opts apply to every change.
func (r *CoreResolver) UpdateItems(ctx context.Context, changes []ItemChange, opts ...itemcore.UpdateOption) ([]*item.Item, error) {
	if len(changes) == 0 {
		return nil, itemcore.Invalid("changes must not be empty")
	}
	if len(changes) > MaxBatchChanges {
		return nil, itemcore.Invalid("too many changes: %d, at most %d", len(changes), MaxBatchChanges)
	}

	ids := make([]string, len(changes))
	count := make(map[string]int, len(changes))
	for i, c := range changes {
		ids[i], _ = r.Core.NormalizeID(c.ID)
		count[ids[i]]++
	}
	changes, carried := r.foldLinkRemovals(changes, ids)
	// Each change is judged as if the ones before it were written, so a rule
	// that spans changes (a cycle of two crossing links, a type change of a
	// parent and of its child) refuses the batch here, not at the second write.
	projection := &CoreResolver{Core: r.Core.Projection()}
	var failures []BatchFailure
	for i, c := range changes {
		var err error
		if count[ids[i]] > 1 {
			err = itemcore.Invalid("%s occurs more than once in the call", c.ID)
		} else if c.Input.Archived != nil && len(carried[i]) > 0 {
			// The caller sent the move alone; the removal of the link was folded into it.
			err = itemcore.Invalid("%s cannot move in the call that removes its link with %s: remove the link in a call of its own", c.ID, strings.Join(carried[i], ", "))
		} else if err = r.checkReadable(ids[i], r.removedEdges(ids[i], c.Input), nil); err == nil {
			err = r.checkUpdate(projection, c, ids, opts)
		}
		if err != nil {
			failures = append(failures, BatchFailure{ID: c.ID, Err: err})
		}
	}
	if failures != nil {
		return nil, &BatchError{Refused: true, Failures: failures}
	}

	inCall := make(map[string]bool, len(ids))
	for _, id := range ids {
		inCall[id] = true
	}
	written := make([]*item.Item, 0, len(changes))
	for i, c := range changes {
		b, err := r.updateItemIn(ctx, c.ID, c.Input, inCall, opts...)
		if b != nil {
			// Written, even if the edit of a link's other file failed after it.
			written = append(written, b)
		}
		if err != nil {
			if len(carried[i]) > 0 && b == nil {
				err = fmt.Errorf("%w (the link with %s is still declared in this item's file)", err, strings.Join(carried[i], ", "))
			}
			skipped := make([]string, 0, len(changes)-i-1)
			for _, later := range changes[i+1:] {
				skipped = append(skipped, later.ID)
			}
			return nil, &BatchError{Failures: []BatchFailure{{ID: c.ID, Err: err}}, Written: written, Skipped: skipped}
		}
	}
	return written, nil
}

// checkUpdate judges one change like the write would, short of the write, and
// on success projects the change, and the removal of its links from the other
// files, into projection for the checks that follow. The etag and status
// policy are those of the stored item.
func (r *CoreResolver) checkUpdate(projection *CoreResolver, c ItemChange, ids []string, opts []itemcore.UpdateOption) error {
	// A move changes no field, so there is nothing to project.
	if c.Input.Archived != nil {
		return r.checkMove(c.ID, c.Input)
	}
	p, err := projection.applyUpdate(c.ID, c.Input)
	if err != nil {
		return err
	}
	if err := r.Core.CheckUpdate(p.prev, p.b, c.Input.IfMatch, withInputExtras(c.Input.SetExtra, c.Input.UnsetExtra, opts)...); err != nil {
		return err
	}
	projection.Core.Project(p.b)
	// The other item of the call, if it is one, removes its side in its own change.
	projection.projectRemovals(p.b.ID, projection.removedEdges(p.b.ID, c.Input), ids)
	return nil
}

// foldLinkRemovals moves the removal of a link from the file of the other
// item into that item's own change, when it has one in the call: the item is
// then written once, and its IfMatch is checked against the etag the client
// sent, which an edit made on the side would have changed. A link whose other
// item has no change in the call is removed from that file after the write of
// the change that removes it (see updateItemIn). The caller's changes stay
// untouched. carried[j] names the items whose link removal change j now
// carries.
func (r *CoreResolver) foldLinkRemovals(changes []ItemChange, ids []string) (out []ItemChange, carried [][]string) {
	index := make(map[string]int, len(ids))
	for i, id := range ids {
		index[id] = i
	}
	out = slices.Clone(changes)
	carried = make([][]string, len(changes))
	for i, c := range changes {
		for _, e := range r.removedEdges(ids[i], c.Input) {
			// The change at i removes the edge from its own file; the other
			// item's change removes it from the other's file.
			if e.Blocker == ids[i] {
				if j, ok := index[e.Waiting]; ok && j != i {
					out[j].Input.RemoveBlockedBy = append(slices.Clone(out[j].Input.RemoveBlockedBy), e.Blocker)
					carried[j] = append(carried[j], changes[i].ID)
				}
			} else if j, ok := index[e.Blocker]; ok && j != i {
				out[j].Input.RemoveBlocking = append(slices.Clone(out[j].Input.RemoveBlocking), e.Waiting)
				carried[j] = append(carried[j], changes[i].ID)
			}
		}
	}
	return out, carried
}
