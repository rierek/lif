package itemgraph

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// A client holds the etag of the worktree file of a linked item while a change
// of the main file has put the main version into memory. Its write is built on
// that version, so it is refused, with or without a gate; after a fresh read
// the same write goes through and the worktree keeps its text.
func TestWriteBuiltOnTheMainVersionOfALinkedItemIsRefused(t *testing.T) {
	ctx := context.Background()
	const id, other = "beans-lw01", "beans-lw02"
	str := func(s string) *string { return &s }
	update := func(input model.UpdateItemInput) func(r *CoreResolver, etag string) error {
		return func(r *CoreResolver, etag string) error {
			input.IfMatch = &etag
			_, err := r.UpdateItem(ctx, id, input)
			return err
		}
	}
	writes := map[string]func(r *CoreResolver, etag string) error{
		"priority":    update(model.UpdateItemInput{Priority: str("high")}),
		"title":       update(model.UpdateItemInput{Title: str("Renamed")}),
		"body append": update(model.UpdateItemInput{BodyMod: &model.BodyModification{Append: str("appended")}}),
		"status":      update(model.UpdateItemInput{Status: str("in-progress")}),
		"link removal": func(r *CoreResolver, etag string) error {
			_, err := r.RemoveBlockedBy(ctx, id, other, &etag)
			return err
		},
	}
	for name, write := range writes {
		for _, gated := range []bool{false, true} {
			t.Run(name+", gate "+strconv.FormatBool(gated), func(t *testing.T) {
				r := newTestResolver(t)
				createTyped(t, r, other, "task", "")
				createItems(t, r, &item.Item{ID: id, Title: "Linked", Type: "task", BlockedBy: []string{other}})
				if err := r.Core.StartWatching(); err != nil {
					t.Fatal(err)
				}
				t.Cleanup(func() { _ = r.Core.Unwatch() })
				main := filepath.Join(r.Core.Root(), mustGet(t, r, id).Path)
				dir := linkToWorktree(t, r, id)
				worktree := filepath.Join(dir, filepath.Base(main))
				held := mustGet(t, r, id).ETag()

				content, err := os.ReadFile(main)
				if err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(main, append(content, "changed in main\n"...), 0o644); err != nil {
					t.Fatal(err)
				}
				waitForBody(t, r, id, "changed in main")
				before, err := os.ReadFile(worktree)
				if err != nil {
					t.Fatal(err)
				}
				gates := 0
				if gated {
					r.BeforeMutation = func(Mutation) (bool, error) { gates++; return true, nil }
				}

				err = write(r, held)

				var mismatch *itemcore.ETagMismatchError
				if !errors.As(err, &mismatch) {
					t.Errorf("write = %v, want a conflict", err)
				}
				if after, err := os.ReadFile(worktree); err != nil || !slices.Equal(after, before) {
					t.Errorf("worktree file = %q (%v), want it unchanged", after, err)
				}
				if gates != 0 {
					t.Errorf("the gate ran %d times for a refused write", gates)
				}

				if err := write(r, mustGet(t, r, id).ETag()); err != nil {
					t.Fatalf("write after one fresh read = %v", err)
				}
				files, err := filepath.Glob(filepath.Join(dir, id+"*.md"))
				if err != nil || len(files) != 1 {
					t.Fatalf("worktree files = %v, %v", files, err)
				}
				after, err := os.ReadFile(files[0])
				if err != nil || !strings.Contains(string(after), "in the worktree") || strings.Contains(string(after), "changed in main") {
					t.Errorf("worktree file = %q (%v), want the worktree text", after, err)
				}
			})
		}
	}
}

func mustGet(t *testing.T, r *CoreResolver, id string) *item.Item {
	t.Helper()
	b, err := r.Core.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	return b
}
