package itemgraph

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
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

// A title change renames the file while other writes are on their way: the
// store keeps one file, and a write that succeeded is in it.
func TestWritesBesideATitleChange(t *testing.T) {
	const writers, rounds = 4, 50
	ctx := context.Background()
	for _, withIfMatch := range []bool{false, true} {
		t.Run("ifMatch "+strconv.FormatBool(withIfMatch), func(t *testing.T) {
			r := newTestResolver(t)
			twoFiles, lost := 0, 0
			for round := range rounds {
				id := "beans-tc-" + strconv.Itoa(round)
				createTyped(t, r, id, "task", "")
				before, err := r.Core.Get(id)
				if err != nil {
					t.Fatal(err)
				}
				var ifMatch *string
				if withIfMatch {
					etag := before.ETag()
					ifMatch = &etag
				}
				errs := make([]error, writers)
				var wg sync.WaitGroup
				wg.Go(func() {
					title := "zz renamed"
					_, _ = r.UpdateItem(ctx, id, model.UpdateItemInput{Title: &title})
				})
				for i := range writers {
					wg.Go(func() {
						_, errs[i] = r.UpdateItem(ctx, id, model.UpdateItemInput{AddTags: []string{"t" + strconv.Itoa(i)}, IfMatch: ifMatch})
					})
				}
				wg.Wait()
				files, err := filepath.Glob(filepath.Join(r.Core.Root(), id+"*.md"))
				if err != nil {
					t.Fatal(err)
				}
				if len(files) != 1 {
					twoFiles++
					continue
				}
				data, err := os.ReadFile(files[0])
				if err != nil {
					t.Fatal(err)
				}
				for i := range writers {
					if errs[i] == nil && !strings.Contains(string(data), "- t"+strconv.Itoa(i)+"\n") {
						lost++
					}
				}
			}
			if twoFiles+lost > 0 {
				t.Errorf("%d of %d rounds left two files, %d writes were lost without an error", twoFiles, rounds, lost)
			}
		})
	}
}
