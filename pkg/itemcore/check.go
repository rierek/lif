package itemcore

import "github.com/rierek/lif/pkg/item"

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
