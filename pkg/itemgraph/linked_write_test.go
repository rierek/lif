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
// of the main file and a reload have put the main version into memory. A write
// built on it is refused, with or without a gate; after a fresh read the same
// write goes through and the worktree keeps its text.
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
				if err := r.Core.Load(); err != nil {
					t.Fatal(err)
				}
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

// Memory is behind the file of a normal item, as after a watcher event that is
// late or lost, while the client holds the etag of the file: the write built on
// the old copy is refused, and the same write goes through after it.
func TestWriteBuiltOnAnOutdatedCopyIsRefusedOnce(t *testing.T) {
	const id = "beans-rf01"
	r := newTestResolver(t)
	createTyped(t, r, id, "task", "")
	file := filepath.Join(r.Core.Root(), mustGet(t, r, id).Path)
	content, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	content = append(content, "written elsewhere\n"...)
	if err := os.WriteFile(file, content, 0o644); err != nil {
		t.Fatal(err)
	}
	etag, priority := item.ETagOf(content), "high"
	save := func() error {
		_, err := r.UpdateItem(context.Background(), id, model.UpdateItemInput{Priority: &priority, IfMatch: &etag})
		return err
	}

	var mismatch *itemcore.ETagMismatchError
	if err := save(); !errors.As(err, &mismatch) {
		t.Errorf("save = %v, want a conflict", err)
	}
	if after, err := os.ReadFile(file); err != nil || !slices.Equal(after, content) {
		t.Errorf("file = %q (%v), want it unchanged", after, err)
	}
	if err := save(); err != nil {
		t.Fatalf("second save = %v", err)
	}
	if got := mustGet(t, r, id); !strings.Contains(got.Body, "written elsewhere") || got.Priority != "high" {
		t.Errorf("item = %q, %s: want both writes", got.Body, got.Priority)
	}
}

// The file moved on while memory and the client still hold the old state: the
// write is refused before its gate runs. A file that cannot be read is an error
// of its own, not a conflict.
func TestGateDoesNotRunForAnIfMatchTheFileHasLeft(t *testing.T) {
	const id = "beans-gi01"
	for name, change := range map[string]struct {
		file     func(path string, content []byte) error
		conflict bool
	}{
		"another process wrote the file": {func(path string, content []byte) error {
			return os.WriteFile(path, append(content, "written elsewhere\n"...), 0o644)
		}, true},
		"the file cannot be read": {func(path string, _ []byte) error {
			if err := os.Remove(path); err != nil {
				return err
			}
			return os.Mkdir(path, 0o755)
		}, false},
	} {
		t.Run(name, func(t *testing.T) {
			r := newTestResolver(t)
			createTyped(t, r, id, "task", "")
			held := mustGet(t, r, id)
			path := filepath.Join(r.Core.Root(), held.Path)
			content, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			if err := change.file(path, content); err != nil {
				t.Fatal(err)
			}
			gates := 0
			r.BeforeMutation = func(Mutation) (bool, error) { gates++; return true, nil }
			etag, status := held.ETag(), "in-progress"

			_, err = r.UpdateItem(context.Background(), id, model.UpdateItemInput{Status: &status, IfMatch: &etag})

			var mismatch *itemcore.ETagMismatchError
			if err == nil || errors.As(err, &mismatch) != change.conflict {
				t.Errorf("write = %v, want a conflict: %v", err, change.conflict)
			}
			if gates != 0 {
				t.Errorf("the gate ran %d times", gates)
			}
		})
	}
}
