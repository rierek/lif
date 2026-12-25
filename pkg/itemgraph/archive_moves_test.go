package itemgraph

import (
	"context"
	"errors"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func finishedItems(t *testing.T, r *CoreResolver, n int) []*item.Item {
	t.Helper()
	items := batchItems(t, r, n)
	for i, b := range items {
		done, err := r.UpdateItem(context.Background(), b.ID, status("completed"))
		if err != nil {
			t.Fatal(err)
		}
		items[i] = done
	}
	return items
}

func moves(items []*item.Item, archived bool) []ItemChange {
	var out []ItemChange
	for _, b := range items {
		etag := b.ETag()
		out = append(out, ItemChange{ID: b.ID, Input: model.UpdateItemInput{Archived: &archived, IfMatch: &etag}})
	}
	return out
}

func wantPlace(t *testing.T, r *CoreResolver, items []*item.Item, archived bool) {
	t.Helper()
	for _, b := range items {
		if got := r.Core.IsArchived(b.ID); got != archived {
			t.Errorf("%s archived = %v, want %v", b.ID, got, archived)
		}
	}
}

// A move writes nothing, so the etag sent is the etag returned, and Undo is the
// same call with them.
func TestUpdateItemsMovesAndMovesBack(t *testing.T) {
	r := newTestResolver(t)
	ctx := context.Background()
	items := finishedItems(t, r, 3)

	moved, err := r.UpdateItems(ctx, moves(items, true))
	if err != nil {
		t.Fatal(err)
	}
	for i, b := range moved {
		if b.ETag() != items[i].ETag() {
			t.Errorf("%s etag = %s, want %s", b.ID, b.ETag(), items[i].ETag())
		}
	}
	wantPlace(t, r, items, true)

	if _, err := r.UpdateItems(ctx, moves(moved, false)); err != nil {
		t.Fatal(err)
	}
	wantPlace(t, r, items, false)
}

func TestUpdateItemsMovesNothingWhenOneMoveIsRefused(t *testing.T) {
	r := newTestResolver(t)
	items := finishedItems(t, r, 3)
	for name, refuse := range map[string]func([]ItemChange){
		"unfinished": func(c []ItemChange) {
			open, err := r.UpdateItem(context.Background(), c[1].ID, status("todo"))
			if err != nil {
				t.Fatal(err)
			}
			etag := open.ETag()
			c[1].Input.IfMatch = &etag
		},
		"stale etag": func(c []ItemChange) { c[1].Input.IfMatch = new("stale") },
	} {
		changes := moves(items, true)
		refuse(changes)
		_, err := r.UpdateItems(context.Background(), changes)
		var batch *BatchError
		if !errors.As(err, &batch) || !batch.Refused || len(batch.Failures) != 1 || batch.Failures[0].ID != items[1].ID {
			t.Errorf("%s: error = %v, want a refusal of %s alone", name, err, items[1].ID)
		}
		wantPlace(t, r, items, false)
	}
}

func TestUpdateItemsNamesTheLinkThatStopsAMove(t *testing.T) {
	r := newTestResolver(t)
	ctx := context.Background()
	items := batchItems(t, r, 2)
	blocker, b := items[0], items[1]
	if _, err := r.UpdateItem(ctx, b.ID, model.UpdateItemInput{AddBlockedBy: []string{blocker.ID}}); err != nil {
		t.Fatal(err)
	}
	b, err := r.UpdateItem(ctx, b.ID, status("completed"))
	if err != nil {
		t.Fatal(err)
	}
	changes := append([]ItemChange{{ID: blocker.ID, Input: model.UpdateItemInput{RemoveBlocking: []string{b.ID}}}}, moves([]*item.Item{b}, true)...)

	_, err = r.UpdateItems(ctx, changes)
	var batch *BatchError
	want := b.ID + " cannot move in the call that removes its link with " + blocker.ID + ": remove the link in a call of its own"
	if !errors.As(err, &batch) || !batch.Refused || len(batch.Failures) != 1 || batch.Failures[0].Err.Error() != want {
		t.Errorf("error = %v, want the refusal %q", err, want)
	}
	wantPlace(t, r, []*item.Item{b}, false)
}

func TestArchivedGoesAlone(t *testing.T) {
	r := newTestResolver(t)
	b := finishedItems(t, r, 1)[0]
	yes, todo := true, "todo"
	for name, input := range map[string]model.UpdateItemInput{
		"status":     {Archived: &yes, Status: &todo},
		"empty tags": {Archived: &yes, AddTags: []string{}},
	} {
		_, err := r.UpdateItem(context.Background(), b.ID, input)
		var invalid *itemcore.ValidationError
		if !errors.As(err, &invalid) || err.Error() != "archived goes alone: remove the other fields from the update" {
			t.Errorf("%s: error = %v", name, err)
		}
	}
	wantPlace(t, r, []*item.Item{b}, false)
	if got := statusOf(t, r, b.ID); got != "completed" {
		t.Errorf("status = %s, want completed", got)
	}
}

func TestMoveNeedsIfMatchWhenRequired(t *testing.T) {
	r := newTestResolver(t)
	b := finishedItems(t, r, 1)[0]
	r.Core.Config().Items.RequireIfMatch = true
	yes := true
	input := model.UpdateItemInput{Archived: &yes}

	var required *itemcore.ETagRequiredError
	if _, err := r.UpdateItem(context.Background(), b.ID, input); !errors.As(err, &required) {
		t.Errorf("updateItem = %v, want ETagRequiredError", err)
	}
	if _, err := r.UpdateItems(context.Background(), []ItemChange{{ID: b.ID, Input: input}}); !errors.As(err, &required) {
		t.Errorf("updateItems = %v, want ETagRequiredError", err)
	}
	wantPlace(t, r, []*item.Item{b}, false)
}

func TestArchiveItemHoldsTheStatusRule(t *testing.T) {
	r := newTestResolver(t)
	b := batchItems(t, r, 1)[0]
	var invalid *itemcore.ValidationError
	if _, err := r.ArchiveItem(context.Background(), b.ID); !errors.As(err, &invalid) {
		t.Errorf("archiveItem of a todo item = %v, want ValidationError", err)
	}
	wantPlace(t, r, []*item.Item{b}, false)
}
