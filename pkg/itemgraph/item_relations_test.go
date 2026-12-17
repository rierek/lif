package itemgraph

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

// storeFile writes an item file by hand, so a test can hold links Core.Create
// would refuse (a broken link, a duplicate). fm lists extra front matter lines.
func storeFile(t *testing.T, root, id, status string, fm ...string) {
	t.Helper()
	text := fmt.Sprintf("---\ntitle: Item %s\nstatus: %s\ntype: task\n%s\n---\n", id, status, strings.Join(fm, "\n"))
	if err := os.WriteFile(filepath.Join(root, id+"--item-"+id+".md"), []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func ids(items []*item.Item) []string {
	out := make([]string, len(items))
	for i, b := range items {
		out[i] = b.ID
	}
	return out
}

func sortedCopy(s []string) []string {
	c := slices.Clone(s)
	slices.Sort(c)
	return c
}

// An unsorted order would make the list jump around in the drawer.
func assertDefaultOrder(t *testing.T, r *CoreResolver, got []*item.Item) {
	t.Helper()
	want := make([]*item.Item, len(got))
	copy(want, got)
	r.Core.Config().Sorter().Sort(want, item.SortDefault, false)
	if !slices.Equal(ids(got), ids(want)) {
		t.Errorf("order = %v, want default sort order %v", ids(got), ids(want))
	}
}

func TestItemAttachments(t *testing.T) {
	r := newTestResolver(t)
	ctx := context.Background()
	storeFile(t, r.Core.Root(), "a1", "todo")
	storeFile(t, r.Core.Root(), "a2", "todo")
	dir := filepath.Join(r.Core.Root(), "attachments", "a1")
	if err := os.MkdirAll(filepath.Join(dir, "subdir"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, n := range []string{"b.txt", "a.png", "C.md"} {
		if err := os.WriteFile(filepath.Join(dir, n), nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := r.Core.Load(); err != nil {
		t.Fatal(err)
	}

	a1, _ := r.Core.Get("a1")
	got, err := r.ItemAttachments(ctx, a1)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"C.md", "a.png", "b.txt"}; !slices.Equal(got, want) {
		t.Errorf("attachments = %v, want %v (sorted, no sub-directory)", got, want)
	}

	a2, _ := r.Core.Get("a2")
	got, err = r.ItemAttachments(ctx, a2)
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || len(got) != 0 {
		t.Errorf("attachments without a folder = %#v, want an empty, non-nil list", got)
	}
}

func TestItemBlockedItems(t *testing.T) {
	r := newTestResolver(t)
	ctx := context.Background()
	root := r.Core.Root()
	// R lists X, Z, a broken link and X again in blocking. Y and Z list R in blocked_by.
	storeFile(t, root, "r", "todo", "blocking:", "  - x", "  - z", "  - gone", "  - x")
	storeFile(t, root, "x", "todo")
	storeFile(t, root, "y", "todo", "blocked_by:", "  - r")
	storeFile(t, root, "z", "todo", "blocked_by:", "  - r")
	storeFile(t, root, "unrelated", "todo")
	if err := r.Core.Load(); err != nil {
		t.Fatal(err)
	}

	rItem, _ := r.Core.Get("r")
	got, err := r.ItemBlockedItems(ctx, rItem, nil)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"x", "y", "z"}; !slices.Equal(sortedCopy(ids(got)), want) {
		t.Errorf("blockedItems = %v, want x, y, z once each (own blocking, incoming blocked_by, no broken link)", ids(got))
	}
	assertDefaultOrder(t, r, got)

	// Item.blocking keeps its meaning: the own list only (as it was, a repeated
	// entry shows twice), no incoming links.
	own, err := r.ItemBlocking(ctx, rItem, nil)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"x", "z"}; !slices.Equal(slices.Compact(sortedCopy(ids(own))), want) {
		t.Errorf("blocking = %v, want x, z (own list only)", ids(own))
	}
}

func TestItemActiveBlockers(t *testing.T) {
	r := newTestResolver(t)
	ctx := context.Background()
	root := r.Core.Root()
	// t waits on b1 (own blocked_by), b2 (b2 lists it in blocking), b3 (completed)
	// and, through its parent a, on b1 again and b4.
	storeFile(t, root, "a", "todo", "blocked_by:", "  - b1", "  - b4")
	storeFile(t, root, "t", "todo", "parent: a", "blocked_by:", "  - b1", "  - b3")
	storeFile(t, root, "b1", "todo")
	storeFile(t, root, "b2", "in-progress", "blocking:", "  - t")
	storeFile(t, root, "b3", "completed")
	storeFile(t, root, "b4", "todo")
	storeFile(t, root, "free", "todo")
	if err := r.Core.Load(); err != nil {
		t.Fatal(err)
	}

	tItem, _ := r.Core.Get("t")
	got, err := r.ItemActiveBlockers(ctx, tItem)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"b1", "b2", "b4"}; !slices.Equal(sortedCopy(ids(got)), want) {
		t.Errorf("activeBlockers = %v, want b1, b2, b4 once each (b3 is completed)", ids(got))
	}
	assertDefaultOrder(t, r, got)

	// The server's blocked rule and the list never disagree.
	blocked := r.Core.BlockedIDs()
	for _, b := range r.Core.All() {
		list, err := r.ItemActiveBlockers(ctx, b)
		if err != nil {
			t.Fatal(err)
		}
		if blocked[b.ID] != (len(list) > 0) {
			t.Errorf("%s: in BlockedIDs = %v, activeBlockers = %v", b.ID, blocked[b.ID], ids(list))
		}
	}
	if len(blocked) == 0 || blocked["free"] {
		t.Errorf("BlockedIDs = %v, want t, a and others blocked, free not", blocked)
	}

	free, _ := r.Core.Get("free")
	none, err := r.ItemActiveBlockers(ctx, free)
	if err != nil {
		t.Fatal(err)
	}
	if none == nil || len(none) != 0 {
		t.Errorf("activeBlockers of a free item = %#v, want an empty, non-nil list", none)
	}
}
