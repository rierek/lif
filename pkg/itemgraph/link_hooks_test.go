package itemgraph

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// hookRun is what one write did: whether the gate stopped it, the hooks it
// asked and the files it changed.
type hookRun struct {
	refused bool
	stages  []string
	changed []bool
}

// TestSingleMutationsRunTheHooksOfUpdateItem compares each single mutation
// with the updateItem that makes the same change, under a gate that refuses
// and one that lets pass.
func TestSingleMutationsRunTheHooksOfUpdateItem(t *testing.T) {
	ctx := context.Background()
	const epic, x, y = "beans-hkep", "beans-hkxx", "beans-hkyy"
	refusal := errors.New("refused by the gate")
	parent := epic

	cases := []struct {
		name   string
		linked bool // y is blocked by x before the write
		single func(r *CoreResolver) (*item.Item, error)
		id     string
		input  model.UpdateItemInput
	}{
		{"addBlockedBy", false, func(r *CoreResolver) (*item.Item, error) { return r.AddBlockedBy(ctx, y, x, nil) },
			y, model.UpdateItemInput{AddBlockedBy: []string{x}}},
		{"addBlocking", false, func(r *CoreResolver) (*item.Item, error) { return r.AddBlocking(ctx, x, y, nil) },
			x, model.UpdateItemInput{AddBlocking: []string{y}}},
		{"removeBlockedBy", true, func(r *CoreResolver) (*item.Item, error) { return r.RemoveBlockedBy(ctx, y, x, nil) },
			y, model.UpdateItemInput{RemoveBlockedBy: []string{x}}},
		{"removeBlocking, declared by the other file", true, func(r *CoreResolver) (*item.Item, error) { return r.RemoveBlocking(ctx, x, y, nil) },
			x, model.UpdateItemInput{RemoveBlocking: []string{y}}},
		{"setParent", false, func(r *CoreResolver) (*item.Item, error) { return r.SetParent(ctx, y, &parent, nil) },
			y, model.UpdateItemInput{Parent: &parent}},
	}

	run := func(t *testing.T, linked bool, gate error, write func(r *CoreResolver) (*item.Item, error)) hookRun {
		t.Helper()
		r := newTestResolver(t)
		createTyped(t, r, epic, "epic", "")
		createTyped(t, r, x, "task", "")
		createTyped(t, r, y, "task", "")
		if linked {
			if _, err := r.AddBlockedBy(ctx, y, x, nil); err != nil {
				t.Fatal(err)
			}
		}
		before := [][]byte{fileOf(t, r, x), fileOf(t, r, y)}
		rec := newRecorder(r)
		rec.beforeFn = func(Mutation) (bool, error) { return false, gate }
		_, err := write(r)
		if err != nil && !errors.Is(err, refusal) {
			t.Fatal(err)
		}
		return hookRun{err != nil, rec.stages(), []bool{!bytes.Equal(before[0], fileOf(t, r, x)), !bytes.Equal(before[1], fileOf(t, r, y))}}
	}

	for _, c := range cases {
		for _, gate := range []error{refusal, nil} {
			t.Run(c.name, func(t *testing.T) {
				got := run(t, c.linked, gate, c.single)
				want := run(t, c.linked, gate, func(r *CoreResolver) (*item.Item, error) { return r.UpdateItem(ctx, c.id, c.input) })
				if got.refused != want.refused || !slices.Equal(got.stages, want.stages) || !slices.Equal(got.changed, want.changed) {
					t.Errorf("gate %v: single mutation did %+v, updateItem did %+v", gate, got, want)
				}
				if got.refused && slices.Contains(got.changed, true) {
					t.Errorf("a refused write changed a file: %+v", got)
				}
			})
		}
	}
}
