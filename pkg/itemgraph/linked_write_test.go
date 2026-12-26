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

// subscriber follows the store as a client does: it saves with the etag of the
// last event it got for the item.
type subscriber struct {
	events <-chan []itemcore.ItemEvent
	id     string
	etag   string
	gone   bool
}

func subscribe(t *testing.T, r *CoreResolver, id string) *subscriber {
	t.Helper()
	events, unsubscribe := r.Core.Subscribe()
	t.Cleanup(unsubscribe)
	return &subscriber{events: events, id: id, etag: mustGet(t, r, id).ETag()}
}

// read takes what has arrived; fanOut sends before the refused call returns.
func (s *subscriber) read() {
	for {
		select {
		case batch := <-s.events:
			for _, e := range batch {
				if e.ItemID != s.id {
					continue
				}
				s.gone = e.Type == itemcore.EventDeleted
				if e.Item != nil {
					s.etag = e.Item.ETag()
				}
			}
		default:
			return
		}
	}
}

// Memory is behind the file of a normal item, as after a watcher event that is
// late or lost: a write with the etag of the last event is refused once, the
// refusal tells the subscriber the new state, and the next write goes through.
func TestRefusedWriteTellsSubscribersWhatIsThere(t *testing.T) {
	ctx := context.Background()
	const id = "beans-rf01"
	str := func(s string) *string { return &s }
	moves := map[string]func(t *testing.T, file string){
		"another process wrote the file": func(t *testing.T, file string) {
			content, err := os.ReadFile(file)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(file, append(content, "written elsewhere\n"...), 0o644); err != nil {
				t.Fatal(err)
			}
		},
		"another process renamed the file": func(t *testing.T, file string) {
			content, err := os.ReadFile(file)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(file, append(content, "written elsewhere\n"...), 0o644); err != nil {
				t.Fatal(err)
			}
			if err := os.Rename(file, filepath.Join(filepath.Dir(file), id+"--new-name.md")); err != nil {
				t.Fatal(err)
			}
		},
	}
	writes := map[string]model.UpdateItemInput{
		"priority":        {Priority: str("high")},
		"status, gated":   {Status: str("in-progress")},
		"body, no status": {BodyMod: &model.BodyModification{Append: str("appended")}},
	}
	for move, change := range moves {
		for name, input := range writes {
			t.Run(move+", "+name, func(t *testing.T) {
				r := newTestResolver(t)
				createTyped(t, r, id, "task", "")
				r.BeforeMutation = func(Mutation) (bool, error) { return true, nil }
				s := subscribe(t, r, id)
				change(t, filepath.Join(r.Core.Root(), mustGet(t, r, id).Path))
				save := func() error {
					in := input
					in.IfMatch = str(s.etag)
					_, err := r.UpdateItem(ctx, id, in)
					return err
				}

				err := save()

				var mismatch *itemcore.ETagMismatchError
				if !errors.As(err, &mismatch) {
					t.Fatalf("save = %v, want a conflict", err)
				}
				s.read()
				if err := save(); err != nil {
					t.Fatalf("save with the etag of the last event = %v", err)
				}
				if got := mustGet(t, r, id); !strings.Contains(got.Body, "written elsewhere") {
					t.Errorf("body = %q, lost the other write", got.Body)
				}
			})
		}
	}
}

// A file that is gone without the watcher having said so: the refusal tells the
// subscriber that the item is.
func TestRefusedWriteOfAGoneItemTellsSubscribers(t *testing.T) {
	r := newTestResolver(t)
	const id = "beans-rf02"
	createTyped(t, r, id, "task", "")
	s := subscribe(t, r, id)
	if err := os.Remove(filepath.Join(r.Core.Root(), mustGet(t, r, id).Path)); err != nil {
		t.Fatal(err)
	}
	priority := "high"

	_, err := r.UpdateItem(context.Background(), id, model.UpdateItemInput{Priority: &priority, IfMatch: &s.etag})

	var mismatch *itemcore.ETagMismatchError
	if !errors.As(err, &mismatch) {
		t.Fatalf("save = %v, want a conflict", err)
	}
	if s.read(); !s.gone {
		t.Error("no DELETED event")
	}
}

// A bulk write with a linked item that memory is behind writes nothing, also
// not the items before it.
func TestBulkWriteWithAStaleLinkedItemWritesNothing(t *testing.T) {
	const first, linked = "beans-bk01", "beans-bk02"
	r := newTestResolver(t)
	createTyped(t, r, first, "task", "")
	createTyped(t, r, linked, "task", "")
	dir := linkToWorktree(t, r, linked)
	file := filepath.Join(dir, mustGet(t, r, linked).Path)
	content, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	held := mustGet(t, r, linked).ETag()
	if err := os.WriteFile(file, append(content, "written elsewhere\n"...), 0o644); err != nil {
		t.Fatal(err)
	}
	before := fileOf(t, r, first)
	priority, firstETag := "high", mustGet(t, r, first).ETag()

	_, err = r.UpdateItems(context.Background(), []ItemChange{
		{ID: first, Input: model.UpdateItemInput{Priority: &priority, IfMatch: &firstETag}},
		{ID: linked, Input: model.UpdateItemInput{Priority: &priority, IfMatch: &held}},
	})

	var mismatch *itemcore.ETagMismatchError
	if !errors.As(err, &mismatch) && (err == nil || !strings.Contains(err.Error(), "etag mismatch")) {
		t.Errorf("UpdateItems() = %v, want a conflict", err)
	}
	wantFile(t, r, first, before)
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
