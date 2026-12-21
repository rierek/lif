package itemcore

import (
	"io"
	"maps"

	"github.com/rierek/lif/pkg/item"
)

// CheckUpdate runs the rules of Update that need no write, on the stored item
// prev and the item next as the change would leave it: the etag (an If-Match
// must match prev, and under require_if_match one is needed) and the status
// policy, measured from the status prev has, with the extra ops of opts
// applied. It writes nothing and takes no lock on a file; Update checks the
// same rules again under its lock. The batch write calls it for every change
// before the first write.
func (c *Core) CheckUpdate(prev, next *item.Item, ifMatch *string, opts ...UpdateOption) error {
	if ifMatch == nil || *ifMatch == "" {
		if c.config != nil && c.config.Items.RequireIfMatch {
			return &ETagRequiredError{}
		}
	} else if etag := prev.ETag(); *ifMatch != etag {
		return &ETagMismatchError{Provided: *ifMatch, Current: etag}
	}
	if next.Status == prev.Status {
		return nil
	}
	if fields := c.requiredFieldsFor(next.Status); len(fields) > 0 {
		if missing := MissingRequiredFields(PreviewExtras(next, opts...), fields); len(missing) > 0 {
			return &PolicyViolationError{ItemID: next.ID, Status: next.Status, Missing: missing}
		}
	}
	return nil
}

// Projection returns a copy of c to judge a series of changes against, each
// as if the ones before it were written: the batch check puts every checked
// change in with Project, and reads (Get, DetectCycle, ValidateTypeChange,
// ...) see the result. It shares the stored items, never changes them, and
// must not be written to: Update, Create and Delete on it would touch the files
// of the store.
func (c *Core) Projection() *Core {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return &Core{
		root:          c.root,
		config:        c.config,
		items:         maps.Clone(c.items),
		dirty:         map[string]bool{},
		worktreeLinks: maps.Clone(c.worktreeLinks),
		mainPaths:     maps.Clone(c.mainPaths),
		subscribers:   map[uint64]*subscription{},
		warnWriter:    io.Discard,
	}
}

// Project puts a copy of b in place of the item with its ID in a Projection.
func (c *Core) Project(b *item.Item) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.setItemLocked(b.ID, b.Clone())
}
