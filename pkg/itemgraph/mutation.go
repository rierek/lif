package itemgraph

import (
	"maps"
	"reflect"
	"slices"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
)

// Mutation describes an item change that hooks react to.
type Mutation struct {
	Event   string     // "created" or "updated"
	Item    *item.Item // state after the change (clone); for a gate: the state about to be written
	Prev    *item.Item // state before (clone); nil for "created"
	Changed []string   // watched fields that differ: built-ins in HookBuiltinWatched order, then extra keys sorted
}

// ChangedFields compares the watched fields of prev and next; tags as a set,
// extra values with reflect.DeepEqual. A nil prev counts as an empty item.
// Extra keys that fail item.IsWatchableKey are skipped.
func ChangedFields(prev, next *item.Item) []string {
	if prev == nil {
		prev = &item.Item{}
	}
	var changed []string
	for _, field := range config.HookBuiltinWatched {
		if builtinDiffers(field, prev, next) {
			changed = append(changed, field)
		}
	}
	return append(changed, changedExtras(prev.Extra, next.Extra)...)
}

// builtinDiffers reports whether the built-in watched field differs between
// prev and next. Every field of config.HookBuiltinWatched needs a case here.
func builtinDiffers(field string, prev, next *item.Item) bool {
	switch field {
	case "status":
		return prev.Status != next.Status
	case "type":
		return prev.Type != next.Type
	case "parent":
		return prev.Parent != next.Parent
	case "tags":
		// The list compare keeps the common case, tags untouched, free of allocation.
		return !slices.Equal(prev.Tags, next.Tags) && !maps.Equal(tagSet(prev.Tags), tagSet(next.Tags))
	}
	return false
}

func tagSet(tags []string) map[string]struct{} {
	set := make(map[string]struct{}, len(tags))
	for _, tag := range tags {
		set[tag] = struct{}{}
	}
	return set
}

// changedExtras returns the watchable keys, sorted, that only one of the two
// maps holds or whose values differ.
func changedExtras(prev, next map[string]any) []string {
	var keys []string
	for key, pv := range prev {
		if nv, ok := next[key]; (!ok || !reflect.DeepEqual(pv, nv)) && item.IsWatchableKey(key) {
			keys = append(keys, key)
		}
	}
	for key := range next {
		if _, ok := prev[key]; !ok && item.IsWatchableKey(key) {
			keys = append(keys, key)
		}
	}
	slices.Sort(keys)
	return keys
}

// after hands a written change to the after hooks; without AfterMutation it
// does nothing. A hook that ran is remembered: its task may have written
// items behind the back of this process (see retryStale). ran says whether
// a hook task started.
func (r *CoreResolver) after(m Mutation) (ran bool) {
	if r.AfterMutation != nil && r.AfterMutation(m) {
		r.hooksRan.Store(true)
		return true
	}
	return false
}

// refreshed returns the item as the hook tasks left it when one ran: a task
// may have written it, and the copy in memory, and so its ETag, is stale until
// the file watcher catches up. Without a hook, or when the file cannot be read,
// it returns b.
func (r *CoreResolver) refreshed(b *item.Item, ran bool) *item.Item {
	if !ran {
		return b
	}
	if fresh, err := r.Core.Refresh(b.ID); err == nil {
		return fresh
	}
	return b
}

// afterUpdate fires the after hooks for the update that took prev to b and
// that Core.Update has written. It fires only when a watched field changed.
func (r *CoreResolver) afterUpdate(prev, b *item.Item) (ran bool) {
	if ch := ChangedFields(prev, b); len(ch) > 0 {
		return r.after(Mutation{Event: "updated", Item: b.Clone(), Prev: prev, Changed: ch})
	}
	return false
}

// gate is the gate point of an update that takes prev to b: all input is
// applied to b, nothing is written yet. It runs BeforeMutation when a watched
// field changes and returns the error that stops the write. ran is true when a
// gate task started. The checks that Core.Update makes anyway come first: a gate
// must not run for a write that would fail with ETagRequiredError,
// ETagMismatchError or PolicyViolationError.
func (r *CoreResolver) gate(prev, b *item.Item, ifMatch *string, opts []itemcore.UpdateOption) (ran bool, err error) {
	if r.BeforeMutation == nil {
		return false, nil
	}
	// The extra fields of this call are written inside Core.Update only: the
	// gate would not see them in b.
	next := itemcore.PreviewExtras(b, opts...)
	ch := ChangedFields(prev, next)
	if len(ch) == 0 {
		return false, nil
	}
	if err := r.validateETag(prev, ifMatch); err != nil { // a stale --if-match must not run a gate task
		return false, err
	}
	if slices.Contains(ch, "status") {
		if missing := itemcore.MissingRequiredFields(next, r.Core.Config().RequiredFieldsFor(next.Status)); len(missing) > 0 {
			return false, &itemcore.PolicyViolationError{ItemID: b.ID, Status: next.Status, Missing: missing}
		}
	}
	ran, err = r.BeforeMutation(Mutation{Event: "updated", Item: next, Prev: prev, Changed: ch})
	if ran {
		r.hooksRan.Store(true)
	}
	return ran, err
}
