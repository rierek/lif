package itemgraph

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func wantPartialWrite(t *testing.T, r *CoreResolver, err error, got *item.Item, id string) {
	t.Helper()
	var partial *itemcore.PartialWriteError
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

	t.Run("rename and link removal both fail: both are said", func(t *testing.T) {
		r := newTestResolver(t)
		a, b := edgeItems(t, r)
		if err := os.Mkdir(filepath.Join(r.Core.Root(), item.BuildFilename(a.ID, "new-title")), 0o755); err != nil {
			t.Fatal(err)
		}
		file := filepath.Join(r.Core.Root(), b.Path)
		if err := os.Chmod(file, 0o444); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = os.Chmod(file, 0o644) })
		if f, err := os.OpenFile(file, os.O_WRONLY, 0); err == nil {
			f.Close()
			t.Skip("the file stays writable here (running as root?)")
		}
		in := title("New title")
		in.RemoveBlocking = []string{b.ID}
		_, err := r.UpdateItem(ctx, a.ID, in)
		if err == nil || !strings.Contains(err.Error(), "renaming its file") || !strings.Contains(err.Error(), "removing its link") {
			t.Errorf("error = %v, want both failures", err)
		}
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

// A short ID that two items answer to is refused before the first write,
// unless the item's list holds it as written.
func TestRemovingAnAmbiguousLinkTarget(t *testing.T) {
	ctx := context.Background()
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
	for _, b := range []*item.Item{{ID: "lif-abcd"}, {ID: "kit-abcd"}, {ID: "lif-x", Blocking: []string{"lif-abcd"}}, {ID: "lif-y", BlockedBy: []string{"abcd"}}} {
		b.Slug, b.Title, b.Status, b.Type = "s", b.ID, "todo", "task"
		if err := r.Core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	before, err := r.Core.Get("lif-x")
	if err != nil {
		t.Fatal(err)
	}

	var ambiguous *itemcore.AmbiguousIDError
	if _, err := r.RemoveBlocking(ctx, "lif-x", "abcd", nil); !errors.As(err, &ambiguous) {
		t.Errorf("RemoveBlocking = %v, want the ambiguous ID", err)
	}
	change := []ItemChange{{ID: "lif-x", Input: model.UpdateItemInput{RemoveBlocking: []string{"abcd"}}}}
	_, err = r.UpdateItems(ctx, change)
	var invalid *itemcore.ValidationError
	if !errors.As(err, &ambiguous) || !errors.As(err, &invalid) {
		t.Errorf("UpdateItems = %v, want the ambiguous ID as a validation error", err)
	}
	if after, _ := r.Core.Get("lif-x"); after.ETag() != before.ETag() {
		t.Errorf("lif-x was written: blocking = %v", after.Blocking)
	}

	got, err := r.RemoveBlockedBy(ctx, "lif-y", "abcd", nil)
	if err != nil || len(got.BlockedBy) != 0 {
		t.Errorf("removing the literal entry: %v, %v", got, err)
	}
}
