package itemgraph

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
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
	cfg := config.Default()
	cfg.Items.Prefix = "beans-" // so that "b3" is a short ID
	itemsDir := filepath.Join(t.TempDir(), ".beans")
	if err := os.MkdirAll(itemsDir, 0755); err != nil {
		t.Fatal(err)
	}
	core := itemcore.New(itemsDir, cfg)
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}
	r := &CoreResolver{Core: core}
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
		{ID: "b3", Input: status("in-progress")}, // short ID: reported as sent
	})
	var be *BatchError
	if !errors.As(err, &be) || !errors.Is(err, stop) {
		t.Fatalf("error = %v, want a *BatchError wrapping the gate's error", err)
	}
	if len(be.Failures) != 1 || be.Failures[0].ID != items[1].ID ||
		len(be.Written) != 1 || be.Written[0].ID != items[0].ID ||
		!reflect.DeepEqual(be.Skipped, []string{"b3"}) {
		t.Errorf("failures %v written %v skipped %v", be.Failures, be.Written, be.Skipped)
	}
	if gateCalls != 2 {
		t.Errorf("gate ran %d times, want 2 (the writes only, none for the check)", gateCalls)
	}
	if statusOf(t, r, items[0].ID) != "in-progress" || statusOf(t, r, items[1].ID) != "todo" || statusOf(t, r, items[2].ID) != "todo" {
		t.Error("store does not match written/skipped")
	}
}

// edgeItems makes a (blocker) and b (waiting) where only b's file declares the
// edge, as a hand-written or merged file can: b.blocked_by lists a, a.blocking
// is empty.
func edgeItems(t *testing.T, r *CoreResolver) (a, b *item.Item) {
	t.Helper()
	items := batchItems(t, r, 2)
	b = items[1]
	b.BlockedBy = []string{items[0].ID}
	if err := r.Core.Update(b, nil); err != nil {
		t.Fatal(err)
	}
	return items[0], b
}

func edgeDeclared(t *testing.T, r *CoreResolver, blocker, waiting string) (inBlocker, inWaiting bool) {
	t.Helper()
	x, err := r.Core.Get(blocker)
	if err != nil {
		t.Fatal(err)
	}
	y, err := r.Core.Get(waiting)
	if err != nil {
		t.Fatal(err)
	}
	return slices.Contains(x.Blocking, waiting), slices.Contains(y.BlockedBy, blocker)
}

func TestRemovingALinkRemovesItFromBothFiles(t *testing.T) {
	ctx := context.Background()
	for name, remove := range map[string]func(r *CoreResolver, a, b string) error{
		"removeBlocking":  func(r *CoreResolver, a, b string) error { _, err := r.RemoveBlocking(ctx, a, b, nil); return err },
		"removeBlockedBy": func(r *CoreResolver, a, b string) error { _, err := r.RemoveBlockedBy(ctx, b, a, nil); return err },
		"updateItem removeBlocking": func(r *CoreResolver, a, b string) error {
			_, err := r.UpdateItem(ctx, a, model.UpdateItemInput{RemoveBlocking: []string{b}})
			return err
		},
		"updateItem removeBlockedBy": func(r *CoreResolver, a, b string) error {
			_, err := r.UpdateItem(ctx, b, model.UpdateItemInput{RemoveBlockedBy: []string{a}})
			return err
		},
	} {
		t.Run(name, func(t *testing.T) {
			r := newTestResolver(t)
			a, b := edgeItems(t, r)
			if err := remove(r, a.ID, b.ID); err != nil {
				t.Fatal(err)
			}
			if inA, inB := edgeDeclared(t, r, a.ID, b.ID); inA || inB {
				t.Errorf("edge still declared: in blocker %v, in waiting %v", inA, inB)
			}
		})
	}

	t.Run("a failed write of the first item leaves the other file alone", func(t *testing.T) {
		r := newTestResolver(t)
		a, b := edgeItems(t, r)
		stale := "0123456789abcdef"
		if _, err := r.RemoveBlocking(ctx, a.ID, b.ID, &stale); err == nil {
			t.Fatal("stale ifMatch accepted")
		}
		if _, inB := edgeDeclared(t, r, a.ID, b.ID); !inB {
			t.Error("the other file was written although the first write failed")
		}
	})
}

func TestAddingALinkTheOtherFileDeclaresIsRefused(t *testing.T) {
	ctx := context.Background()
	r := newTestResolver(t)
	a, b := edgeItems(t, r)

	_, err := r.AddBlocking(ctx, a.ID, b.ID, nil)
	var invalid *itemcore.ValidationError
	want := a.ID + " already blocks " + b.ID
	if !errors.As(err, &invalid) || !strings.Contains(err.Error(), want) {
		t.Errorf("addBlocking error = %v, want %q", err, want)
	}
	if _, err := r.UpdateItem(ctx, a.ID, model.UpdateItemInput{AddBlocking: []string{b.ID}}); err == nil || !strings.Contains(err.Error(), want) {
		t.Errorf("updateItem addBlocking error = %v, want %q", err, want)
	}

	c := batchItems(t, r, 3)[2]
	if _, err := r.AddBlockedBy(ctx, c.ID, b.ID, nil); err != nil {
		t.Fatalf("addBlockedBy: %v", err)
	}
	if _, err := r.AddBlockedBy(ctx, c.ID, b.ID, nil); err == nil || !strings.Contains(err.Error(), b.ID+" already blocks "+c.ID) {
		t.Errorf("adding a present link = %v, want the refusal", err)
	}
	if _, err := r.UpdateItem(ctx, c.ID, model.UpdateItemInput{AddBlockedBy: []string{b.ID}}); err != nil {
		t.Errorf("updateItem naming a link its own file declares must stay a no-op, got %v", err)
	}
	// c waits for b; now b's file may not declare that c waits for it.
	if _, err := r.AddBlocking(ctx, b.ID, c.ID, nil); err == nil || !strings.Contains(err.Error(), b.ID+" already blocks "+c.ID) {
		t.Errorf("addBlocking error = %v, want the refusal", err)
	}
}

func TestUpdateItemsLinkRemovalAndEtags(t *testing.T) {
	ctx := context.Background()

	t.Run("the other item has its own change: written once, its ifMatch holds", func(t *testing.T) {
		r := newTestResolver(t)
		a, b := edgeItems(t, r)
		a, _ = r.Core.Get(a.ID)
		b, _ = r.Core.Get(b.ID)
		etagA, etagB := a.ETag(), b.ETag()
		var events []string
		r.AfterMutation = func(m Mutation) bool { events = append(events, m.Item.ID); return false }

		got, err := r.UpdateItems(ctx, []ItemChange{
			{ID: a.ID, Input: model.UpdateItemInput{RemoveBlocking: []string{b.ID}, IfMatch: &etagA}},
			{ID: b.ID, Input: model.UpdateItemInput{Status: ptr("in-progress"), IfMatch: &etagB}},
		})
		if err != nil {
			t.Fatal(err)
		}
		if len(got) != 2 {
			t.Fatalf("written = %d items, want 2", len(got))
		}
		if inA, inB := edgeDeclared(t, r, a.ID, b.ID); inA || inB {
			t.Errorf("edge still declared: %v %v", inA, inB)
		}
		if n := slices.Index(events, b.ID); n < 0 || slices.Index(events[n+1:], b.ID) >= 0 {
			t.Errorf("hook events %v: %s must be written exactly once", events, b.ID)
		}
	})

	t.Run("the other item has no change: its file is edited, not listed", func(t *testing.T) {
		r := newTestResolver(t)
		a, b := edgeItems(t, r)

		got, err := r.UpdateItems(ctx, []ItemChange{
			{ID: a.ID, Input: model.UpdateItemInput{RemoveBlocking: []string{b.ID}}},
		})
		if err != nil {
			t.Fatal(err)
		}
		if len(got) != 1 || got[0].ID != a.ID {
			t.Errorf("written = %v, want only %s", got, a.ID)
		}
		if _, inB := edgeDeclared(t, r, a.ID, b.ID); inB {
			t.Error("the other file still declares the edge")
		}
	})
}

func ptr[T any](v T) *T { return &v }

// A rule that spans changes refuses the batch at the check: each change is
// judged as if the ones before it were written.
func TestUpdateItemsChecksChangesAgainstTheEarlierOnes(t *testing.T) {
	ctx := context.Background()
	refused := func(t *testing.T, err error, id string) {
		t.Helper()
		var be *BatchError
		if !errors.As(err, &be) || !be.Refused || len(be.Failures) != 1 || be.Failures[0].ID != id || len(be.Written) != 0 {
			t.Fatalf("error = %v, want the check to refuse %s alone, nothing written", err, id)
		}
	}

	t.Run("two crossing links close a cycle", func(t *testing.T) {
		r := newTestResolver(t)
		items := batchItems(t, r, 2)
		a, b := items[0].ID, items[1].ID
		_, err := r.UpdateItems(ctx, []ItemChange{
			{ID: a, Input: model.UpdateItemInput{AddBlocking: []string{b}}},
			{ID: b, Input: model.UpdateItemInput{AddBlocking: []string{a}}},
		})
		refused(t, err, b)
		if !strings.Contains(err.Error(), "cycle") {
			t.Errorf("error = %v, want a cycle", err)
		}
		if got, _ := r.Core.Get(a); len(got.Blocking) != 0 {
			t.Errorf("%s blocking = %v: the first change was written", a, got.Blocking)
		}
	})

	t.Run("both sides declare the same link", func(t *testing.T) {
		r := newTestResolver(t)
		items := batchItems(t, r, 2)
		a, b := items[0].ID, items[1].ID
		_, err := r.UpdateItems(ctx, []ItemChange{
			{ID: a, Input: model.UpdateItemInput{AddBlocking: []string{b}}},
			{ID: b, Input: model.UpdateItemInput{AddBlockedBy: []string{a}}},
		})
		refused(t, err, b)
		if !strings.Contains(err.Error(), a+" already blocks "+b) {
			t.Errorf("error = %v, want the already-blocks refusal", err)
		}
	})

	t.Run("a type change of a parent and of its child", func(t *testing.T) {
		itemsDir := filepath.Join(t.TempDir(), ".beans")
		if err := os.MkdirAll(itemsDir, 0o755); err != nil {
			t.Fatal(err)
		}
		epic, epicOnly, epicOrFeature := []string{"epic"}, []string{"epic"}, []string{"epic", "feature"}
		cfg := config.Default()
		cfg.Types = []config.TypeOverride{
			{Name: "epic", Parents: &epic},
			{Name: "feature", Parents: &epicOnly},
			{Name: "bug", Parents: &epicOrFeature},
		}
		core := itemcore.New(itemsDir, cfg)
		if err := core.Load(); err != nil {
			t.Fatal(err)
		}
		r := &CoreResolver{Core: core}
		createTyped(t, r, "beans-e000", "epic", "")
		createTyped(t, r, "beans-p000", "epic", "beans-e000")
		createTyped(t, r, "beans-c000", "bug", "beans-p000")
		// Alone, each is valid: a feature may hang under epic e000, and a
		// feature c000 may hang under epic p000. Together p000 is a feature
		// and c000 a feature below it.
		_, err := r.UpdateItems(ctx, []ItemChange{
			{ID: "beans-p000", Input: model.UpdateItemInput{Type: strptr("feature")}},
			{ID: "beans-c000", Input: model.UpdateItemInput{Type: strptr("feature")}},
		})
		refused(t, err, "beans-c000")
		if got, _ := r.Core.Get("beans-p000"); got.Type != "epic" {
			t.Errorf("p000 type = %q: the first change was written", got.Type)
		}
	})
}

func TestUpdateItemsLinkRemovalFailures(t *testing.T) {
	ctx := context.Background()

	t.Run("the other file cannot be written: the item is still reported written", func(t *testing.T) {
		r := newTestResolver(t)
		a, b := edgeItems(t, r)
		file := filepath.Join(r.Core.Root(), b.Path)
		if err := os.Chmod(file, 0o444); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = os.Chmod(file, 0o644) })
		if f, err := os.OpenFile(file, os.O_WRONLY, 0); err == nil {
			f.Close()
			t.Skip("the file stays writable here (running as root?)")
		}

		_, err := r.UpdateItems(ctx, []ItemChange{
			{ID: a.ID, Input: model.UpdateItemInput{RemoveBlocking: []string{b.ID}}},
		})
		var be *BatchError
		if !errors.As(err, &be) || len(be.Written) != 1 || be.Written[0].ID != a.ID {
			t.Fatalf("error = %v, want %s in written", err, a.ID)
		}
		if !strings.Contains(err.Error(), "is written, but removing its link") {
			t.Errorf("error = %v, want it to say the item is written", err)
		}
	})

	t.Run("the item that carries the removal fails: the link is still declared", func(t *testing.T) {
		r := newTestResolver(t)
		a, b := edgeItems(t, r)
		stop := errors.New("gate says no")
		r.BeforeMutation = func(m Mutation) (bool, error) {
			if m.Item.ID == b.ID {
				return false, stop
			}
			return false, nil
		}
		_, err := r.UpdateItems(ctx, []ItemChange{
			{ID: a.ID, Input: model.UpdateItemInput{RemoveBlocking: []string{b.ID}}},
			{ID: b.ID, Input: status("in-progress")},
		})
		var be *BatchError
		if !errors.As(err, &be) || !errors.Is(err, stop) || len(be.Written) != 1 {
			t.Fatalf("error = %v, want %s written and the gate's error", err, a.ID)
		}
		if want := "the link with " + a.ID + " is still declared"; !strings.Contains(err.Error(), want) {
			t.Errorf("error = %v, want %q", err, want)
		}
		if _, inB := edgeDeclared(t, r, a.ID, b.ID); !inB {
			t.Error("the edge is gone from b although b was not written")
		}
	})
}
