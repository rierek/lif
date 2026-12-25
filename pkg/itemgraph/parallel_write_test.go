package itemgraph

import (
	"context"
	"slices"
	"strconv"
	"sync"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// TestParallelWritesWithoutIfMatchKeepEveryChange writes one item from many
// goroutines, none with an If-Match: each change is on disk afterwards, or its
// call returned an error. Here no call has a reason to fail. With hooks, every
// gate and after hook reports that it ran, as a task would.
func TestParallelWritesWithoutIfMatchKeepEveryChange(t *testing.T) {
	const writers, rounds = 8, 20
	ctx := context.Background()
	writes := []struct {
		name  string
		write func(r *CoreResolver, id, other string) error
		has   func(b *item.Item, other string) bool
	}{
		{"addBlockedBy", func(r *CoreResolver, id, other string) error {
			_, err := r.AddBlockedBy(ctx, id, other, nil)
			return err
		}, func(b *item.Item, other string) bool { return slices.Contains(b.BlockedBy, other) }},
		{"updateItem", func(r *CoreResolver, id, other string) error {
			_, err := r.UpdateItem(ctx, id, model.UpdateItemInput{AddTags: []string{other}})
			return err
		}, func(b *item.Item, other string) bool { return slices.Contains(b.Tags, other) }},
	}
	for _, w := range writes {
		for _, hooked := range []bool{false, true} {
			name := w.name
			if hooked {
				name += " after a hook ran"
			}
			t.Run(name, func(t *testing.T) {
				r := newTestResolver(t)
				others := make([]string, writers)
				for i := range others {
					others[i] = "beans-pw-" + strconv.Itoa(i)
					createTyped(t, r, others[i], "task", "")
				}
				if hooked {
					r.BeforeMutation = func(Mutation) (bool, error) { return true, nil }
					r.AfterMutation = func(Mutation) bool { return true }
					r.hooksRan.Store(true)
				}
				lost, failed := 0, 0
				for round := range rounds {
					target := "beans-pt-" + strconv.Itoa(round)
					createTyped(t, r, target, "task", "")
					errs := make([]error, writers)
					var wg sync.WaitGroup
					for i, other := range others {
						wg.Go(func() { errs[i] = w.write(r, target, other) })
					}
					wg.Wait()
					disk := onDisk(t, r, target)
					for i, other := range others {
						switch {
						case errs[i] != nil:
							failed++
							t.Log(errs[i])
						case !w.has(disk, other):
							lost++
						}
					}
				}
				if lost+failed > 0 {
					t.Errorf("of %d writes, %d were lost without an error and %d failed", writers*rounds, lost, failed)
				}
			})
		}
	}
}
