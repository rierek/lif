package itemgraph

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func wantPartialWrite(t *testing.T, r *CoreResolver, err error, got *item.Item, id string) {
	t.Helper()
	var partial *PartialWriteError
	if !errors.As(err, &partial) {
		t.Fatalf("error = %v, want a PartialWriteError", err)
	}
	stored, gerr := r.Core.Get(id)
	if gerr != nil {
		t.Fatal(gerr)
	}
	if got == nil || partial.Item.ID != id || partial.Item.ETag() != stored.ETag() {
		t.Errorf("returned %v, error holds %s/%s; want %s/%s", got, partial.Item.ID, partial.Item.ETag(), id, stored.ETag())
	}
}

func TestPartialWriteCarriesTheWrittenItem(t *testing.T) {
	ctx := context.Background()

	t.Run("the other file cannot be written", func(t *testing.T) {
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
		got, err := r.RemoveBlocking(ctx, a.ID, b.ID, nil)
		wantPartialWrite(t, r, err, got, a.ID)
	})

	t.Run("the file cannot be renamed: a batch reports it written", func(t *testing.T) {
		r := newTestResolver(t)
		a := batchItems(t, r, 1)[0]
		// A directory under the target file name makes the rename fail.
		if err := os.Mkdir(filepath.Join(r.Core.Root(), item.BuildFilename(a.ID, "new-title")), 0o755); err != nil {
			t.Fatal(err)
		}
		_, err := r.UpdateItems(ctx, []ItemChange{{ID: a.ID, Input: title("New title")}})
		var batch *BatchError
		if !errors.As(err, &batch) || len(batch.Written) != 1 {
			t.Fatalf("error = %v, want %s in written", err, a.ID)
		}
		wantPartialWrite(t, r, err, batch.Written[0], a.ID)
	})
}

// A short ID that two items answer to names no link; the write must not fail
// after it landed.
func TestRemovingAnAmbiguousLinkTargetSucceeds(t *testing.T) {
	dir := filepath.Join(t.TempDir(), ".beans")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	cfg := config.Default()
	cfg.Items.Prefix, cfg.Items.ExtraPrefixes = "lif-", []string{"kit-"}
	r := &CoreResolver{Core: itemcore.New(dir, cfg)}
	if err := r.Core.Load(); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"lif-x", "lif-abcd", "kit-abcd"} {
		if err := r.Core.Create(&item.Item{ID: id, Slug: "s", Title: id, Status: "todo", Type: "task"}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := r.RemoveBlocking(context.Background(), "lif-x", "abcd", nil); err != nil {
		t.Errorf("RemoveBlocking: %v", err)
	}
	if _, err := r.UpdateItem(context.Background(), "lif-x", model.UpdateItemInput{RemoveBlockedBy: []string{"abcd"}}); err != nil {
		t.Errorf("UpdateItem: %v", err)
	}
}
