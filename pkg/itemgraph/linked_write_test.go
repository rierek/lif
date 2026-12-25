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
	"time"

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

// The linked item of a web client: after a change of the main file the watcher
// sends the main version; the save with its etag is refused once, the refusal
// sends the worktree's state, and the save with that goes through. A delete
// behaves the same.
func TestSubscriberOfALinkedItemSavesAfterOneConflict(t *testing.T) {
	ctx := context.Background()
	const id = "beans-rf03"
	str := func(s string) *string { return &s }
	writes := map[string]func(r *CoreResolver, etag string) error{
		"priority": func(r *CoreResolver, etag string) error {
			_, err := r.UpdateItem(ctx, id, model.UpdateItemInput{Priority: str("high"), IfMatch: &etag})
			return err
		},
		"status": func(r *CoreResolver, etag string) error {
			_, err := r.UpdateItem(ctx, id, model.UpdateItemInput{Status: str("in-progress"), IfMatch: &etag})
			return err
		},
		"delete": func(r *CoreResolver, etag string) error {
			_, err := r.DeleteItem(ctx, id, &etag)
			return err
		},
	}
	for name, write := range writes {
		for _, gated := range []bool{false, true} {
			t.Run(name+", gate "+strconv.FormatBool(gated), func(t *testing.T) {
				r := newTestResolver(t)
				createTyped(t, r, id, "task", "")
				if gated {
					r.BeforeMutation = func(Mutation) (bool, error) { return true, nil }
				}
				if err := r.Core.StartWatching(); err != nil {
					t.Fatal(err)
				}
				t.Cleanup(func() { _ = r.Core.Unwatch() })
				main := filepath.Join(r.Core.Root(), mustGet(t, r, id).Path)
				dir := linkToWorktree(t, r, id)
				worktree := filepath.Join(dir, filepath.Base(main))
				s := subscribe(t, r, id)
				content, err := os.ReadFile(main)
				if err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(main, append(content, "changed in main\n"...), 0o644); err != nil {
					t.Fatal(err)
				}
				waitForBody(t, r, id, "changed in main")
				// The watcher publishes after its lock: take the event of the main version.
				mainETag := mustGet(t, r, id).ETag()
				for deadline := time.Now().Add(5 * time.Second); s.etag != mainETag; s.read() {
					if time.Now().After(deadline) {
						t.Fatal("no event of the main version")
					}
				}
				before, err := os.ReadFile(worktree)
				if err != nil {
					t.Fatal(err)
				}

				err = write(r, s.etag)

				var mismatch *itemcore.ETagMismatchError
				if !errors.As(err, &mismatch) {
					t.Fatalf("write = %v, want a conflict", err)
				}
				if after, err := os.ReadFile(worktree); err != nil || !slices.Equal(after, before) {
					t.Errorf("worktree file = %q (%v), want it unchanged", after, err)
				}
				s.read()
				if err := write(r, s.etag); err != nil {
					t.Fatalf("write with the etag of the last event = %v", err)
				}
				if after, err := os.ReadFile(worktree); err != nil || !strings.Contains(string(after), "in the worktree") {
					t.Errorf("worktree file = %q (%v), want its text", after, err)
				}
			})
		}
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
