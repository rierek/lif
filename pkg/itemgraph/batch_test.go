package itemgraph

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func batchItems(t *testing.T, r *CoreResolver, n int) []*item.Item {
	t.Helper()
	var out []*item.Item
	for i := 1; i <= n; i++ {
		b := &item.Item{ID: fmt.Sprintf("beans-b%d", i), Slug: fmt.Sprintf("batch-%d", i), Title: fmt.Sprintf("Batch %d", i), Status: "todo", Type: "task"}
		if err := r.Core.Create(b); err != nil {
			t.Fatalf("create: %v", err)
		}
		out = append(out, b)
	}
	return out
}

func title(s string) model.UpdateItemInput { return model.UpdateItemInput{Title: &s} }

// status is a change the hooks watch; a title change fires none.
func status(s string) model.UpdateItemInput { return model.UpdateItemInput{Status: &s} }

func statusOf(t *testing.T, r *CoreResolver, id string) string {
	t.Helper()
	b, err := r.Core.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	return b.Status
}

func titleOf(t *testing.T, r *CoreResolver, id string) string {
	t.Helper()
	b, err := r.Core.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	return b.Title
}

func TestUpdateItemsWritesInOrder(t *testing.T) {
	r := newTestResolver(t)
	items := batchItems(t, r, 3)
	var events []string
	r.AfterMutation = func(m Mutation) bool { events = append(events, m.Item.ID); return false }

	got, err := r.UpdateItems(context.Background(), []ItemChange{
		{ID: items[2].ID, Input: status("in-progress")},
		{ID: items[0].ID, Input: status("in-progress")},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].ID != items[2].ID || got[0].Status != "in-progress" || got[1].ID != items[0].ID {
		t.Errorf("result = %v, want the written items in input order", got)
	}
	if want := []string{items[2].ID, items[0].ID}; !reflect.DeepEqual(events, want) {
		t.Errorf("after hooks for %v, want one per write in order %v", events, want)
	}
}

func TestUpdateItemsRefusalWritesNothing(t *testing.T) {
	cfg := config.Default()
	cfg.Items.RequireFieldsOn = map[string][]string{"completed": {"commit"}}
	itemsDir := filepath.Join(t.TempDir(), ".beans")
	if err := os.MkdirAll(itemsDir, 0755); err != nil {
		t.Fatal(err)
	}
	core := itemcore.New(itemsDir, cfg)
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}
	r := &CoreResolver{Core: core}
	items := batchItems(t, r, 5)
	gateCalls := 0
	r.BeforeMutation = func(Mutation) (bool, error) { gateCalls++; return false, nil }

	stale := "0123456789abcdef"
	completed := "completed"
	self := []string{items[3].ID}
	_, err := r.UpdateItems(context.Background(), []ItemChange{
		{ID: items[0].ID, Input: title("fine")},
		{ID: "beans-nope", Input: title("x")},
		{ID: items[1].ID, Input: model.UpdateItemInput{Title: &stale, IfMatch: &stale}},
		{ID: items[2].ID, Input: model.UpdateItemInput{Status: &completed}},
		{ID: items[3].ID, Input: model.UpdateItemInput{AddBlocking: self}},
	})

	var be *BatchError
	if !errors.As(err, &be) {
		t.Fatalf("error = %v, want *BatchError", err)
	}
	var ids []string
	for _, f := range be.Failures {
		ids = append(ids, f.ID)
	}
	if want := []string{"beans-nope", items[1].ID, items[2].ID, items[3].ID}; !reflect.DeepEqual(ids, want) {
		t.Errorf("failures = %v, want %v", ids, want)
	}
	var mismatch *itemcore.ETagMismatchError
	var policy *itemcore.PolicyViolationError
	if !errors.Is(be.Failures[0].Err, itemcore.ErrNotFound) ||
		!errors.As(be.Failures[1].Err, &mismatch) || !errors.As(be.Failures[2].Err, &policy) {
		t.Errorf("failure causes = %v", be.Failures)
	}
	if len(be.Written) != 0 || len(be.Skipped) != 0 || gateCalls != 0 {
		t.Errorf("written %v skipped %v gate calls %d: a refused check writes nothing and runs no gate", be.Written, be.Skipped, gateCalls)
	}
	if got := titleOf(t, r, items[0].ID); got != "Batch 1" {
		t.Errorf("item 1 title = %q, written despite a refusal elsewhere", got)
	}
}

func TestUpdateItemsRefusesDuplicatesAndBadSizes(t *testing.T) {
	r := newTestResolver(t)
	items := batchItems(t, r, 2)
	ctx := context.Background()

	_, err := r.UpdateItems(ctx, []ItemChange{
		{ID: items[0].ID, Input: title("1")},
		{ID: items[1].ID, Input: title("2")},
		{ID: items[0].ID, Input: title("3")},
	})
	var be *BatchError
	if !errors.As(err, &be) || len(be.Failures) != 2 {
		t.Fatalf("error = %v, want both occurrences refused", err)
	}
	if titleOf(t, r, items[1].ID) != "Batch 2" {
		t.Error("a duplicate wrote the other change")
	}

	var invalid *itemcore.ValidationError
	if _, err := r.UpdateItems(ctx, nil); !errors.As(err, &invalid) {
		t.Errorf("empty: error = %v, want a validation error", err)
	}
	many := make([]ItemChange, MaxBatchChanges+1)
	if _, err := r.UpdateItems(ctx, many); !errors.As(err, &invalid) {
		t.Errorf("too many: error = %v, want a validation error", err)
	}
}

func TestUpdateItemsStopsAtFailedWrite(t *testing.T) {
	r := newTestResolver(t)
	items := batchItems(t, r, 3)
	stop := errors.New("gate says no")
	gateCalls := 0
	r.BeforeMutation = func(m Mutation) (bool, error) {
		gateCalls++
		if m.Item.ID == items[1].ID {
			return false, stop
		}
		return false, nil
	}

	_, err := r.UpdateItems(context.Background(), []ItemChange{
		{ID: items[0].ID, Input: status("in-progress")},
		{ID: items[1].ID, Input: status("in-progress")},
		{ID: items[2].ID, Input: status("in-progress")},
	})
	var be *BatchError
	if !errors.As(err, &be) || !errors.Is(err, stop) {
		t.Fatalf("error = %v, want a *BatchError wrapping the gate's error", err)
	}
	if len(be.Failures) != 1 || be.Failures[0].ID != items[1].ID ||
		len(be.Written) != 1 || be.Written[0].ID != items[0].ID ||
		!reflect.DeepEqual(be.Skipped, []string{items[2].ID}) {
		t.Errorf("failures %v written %v skipped %v", be.Failures, be.Written, be.Skipped)
	}
	if gateCalls != 2 {
		t.Errorf("gate ran %d times, want 2 (the writes only, none for the check)", gateCalls)
	}
	if statusOf(t, r, items[0].ID) != "in-progress" || statusOf(t, r, items[1].ID) != "todo" || statusOf(t, r, items[2].ID) != "todo" {
		t.Error("store does not match written/skipped")
	}
}
