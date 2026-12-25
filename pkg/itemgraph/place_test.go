package itemgraph

import (
	"context"
	"errors"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
)

// placeStore holds the sibling group b (high), c, a (low) under one parent, and
// next to it an in-progress child, an archived child and an item of no parent.
func placeStore(t *testing.T) *CoreResolver {
	t.Helper()
	r := newTestResolver(t)
	for _, b := range []*item.Item{
		{ID: "beans-p", Title: "Parent", Status: "todo", Type: "epic"},
		{ID: "beans-a", Title: "A", Status: "todo", Type: "task", Parent: "beans-p", Priority: "low"},
		{ID: "beans-b", Title: "B", Status: "todo", Type: "task", Parent: "beans-p", Priority: "high"},
		{ID: "beans-c", Title: "C", Status: "todo", Type: "task", Parent: "beans-p"},
		{ID: "beans-busy", Title: "Busy", Status: "in-progress", Type: "task", Parent: "beans-p"},
		{ID: "beans-old", Title: "Old", Status: "completed", Type: "task", Parent: "beans-p", Priority: "critical"},
		{ID: "beans-top", Title: "Top", Status: "todo", Type: "task"},
	} {
		b.Slug = item.Slugify(b.Title)
		if err := r.Core.Create(b); err != nil {
			t.Fatalf("create %s: %v", b.ID, err)
		}
	}
	if err := r.Core.Archive("beans-old", nil); err != nil {
		t.Fatalf("archive: %v", err)
	}
	// An open item in the archive, which only a change in place makes: the
	// status of its siblings, so that the archive alone leaves it out.
	old, err := r.Core.Get("beans-old")
	if err != nil {
		t.Fatal(err)
	}
	old.Status = "todo"
	if err := r.Core.Update(old, nil); err != nil {
		t.Fatalf("reopen: %v", err)
	}
	return r
}

// orders gives the order key of every item that has one.
func orders(r *CoreResolver) map[string]string {
	out := map[string]string{}
	for _, b := range r.Core.All() {
		if b.Order != "" {
			out[b.ID] = b.Order
		}
	}
	return out
}

func etagOf(t *testing.T, r *CoreResolver, id string) string {
	t.Helper()
	b, err := r.Core.Get(id)
	if err != nil {
		t.Fatal(err)
	}
	return b.ETag()
}

func TestPlaceItemKeysOnlyTheSiblingGroup(t *testing.T) {
	r := placeStore(t)

	got, others, err := r.PlaceItem(context.Background(), "beans-b", item.PlaceLast, nil, etagOf(t, r, "beans-b"))
	if err != nil {
		t.Fatal(err)
	}
	keys := orders(r)
	if len(keys) != 3 || !(keys["beans-c"] < keys["beans-a"] && keys["beans-a"] < keys["beans-b"]) || keys["beans-c"] == "" {
		t.Errorf("keys = %v, want c < a < b and no other item keyed", keys)
	}
	if got.ID != "beans-b" || got.Order != keys["beans-b"] || got.ETag() != etagOf(t, r, "beans-b") {
		t.Errorf("result = %s order %q, want b as written", got.ID, got.Order)
	}
	if len(others) != 2 || others[0].ID != "beans-c" || others[1].ID != "beans-a" {
		t.Errorf("others = %v, want c and a", others)
	}
}

func TestPlaceItemConflictWritesNothing(t *testing.T) {
	for name, tc := range map[string]struct {
		id, edited string // edited: a file another process changed after the store was read
		pos        item.Placement
		ifMatch    string
	}{
		"stale ifMatch":                     {id: "beans-b", pos: item.PlaceLast, ifMatch: "stale"},
		"stale ifMatch, already in place":   {id: "beans-b", pos: item.PlaceUp, ifMatch: "stale"},
		"a later neighbour changed on disk": {id: "beans-b", pos: item.PlaceLast, edited: "beans-a"},
		"the item changed on disk":          {id: "beans-b", pos: item.PlaceLast, edited: "beans-b"},
	} {
		t.Run(name, func(t *testing.T) {
			r := placeStore(t)
			ifMatch := tc.ifMatch
			if ifMatch == "" {
				ifMatch = etagOf(t, r, tc.id)
			}
			if tc.edited != "" {
				b, _ := r.Core.Get(tc.edited)
				path := filepath.Join(r.Core.Root(), b.Path)
				data, err := os.ReadFile(path)
				if err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(path, append(data, "edited\n"...), 0o644); err != nil {
					t.Fatal(err)
				}
			}
			_, _, err := r.PlaceItem(context.Background(), tc.id, tc.pos, nil, ifMatch)
			var mismatch *itemcore.ETagMismatchError
			if !errors.As(err, &mismatch) {
				t.Fatalf("err = %v, want an etag mismatch", err)
			}
			for _, id := range []string{"beans-a", "beans-b", "beans-c"} {
				b, _ := r.Core.Get(id)
				data, err := os.ReadFile(filepath.Join(r.Core.Root(), b.Path))
				if err != nil || strings.Contains(string(data), "\norder:") {
					t.Errorf("%s was written: %v\n%s", id, err, data)
				}
			}
		})
	}
}

func TestPlaceItemRefusesTheAnchor(t *testing.T) {
	r := placeStore(t)
	for anchor, want := range map[string]string{
		"":           "needs anchorId",
		"beans-nope": "item not found: beans-nope",
		"beans-b":    "relative to itself",
		"beans-top":  "order is scoped per parent",
		"beans-busy": "order is kept per parent and status: beans-busy has status in-progress",
		"beans-old":  "beans-old is archived",
	} {
		_, _, err := r.PlaceItem(context.Background(), "beans-b", item.PlaceBefore, &anchor, etagOf(t, r, "beans-b"))
		var invalid *itemcore.ValidationError
		if !errors.As(err, &invalid) || !strings.Contains(err.Error(), want) {
			t.Errorf("anchor %q: err = %v, want a validation error with %q", anchor, err, want)
		}
	}
	if keys := orders(r); len(keys) != 0 {
		t.Errorf("keys = %v, want none", slices.Sorted(maps.Keys(keys)))
	}
}

func TestPlaceItemRefusesAnArchivedItem(t *testing.T) {
	r := placeStore(t)
	_, _, err := r.PlaceItem(context.Background(), "beans-old", item.PlaceBefore, new("beans-a"), etagOf(t, r, "beans-old"))
	var invalid *itemcore.ValidationError
	if !errors.As(err, &invalid) || !strings.Contains(err.Error(), "beans-old is archived") {
		t.Errorf("err = %v, want the refusal of an archived item", err)
	}
	if keys := orders(r); len(keys) != 0 {
		t.Errorf("keys = %v, want none", keys)
	}
}
