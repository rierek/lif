package data

import (
	"github.com/rierek/lif/pkg/item"
	"reflect"
	"testing"
)

// idsOf extracts IDs in order, for compact order assertions.
func idsOf(beans []*item.Item) []string {
	ids := make([]string, len(beans))
	for i, b := range beans {
		ids[i] = b.ID
	}
	return ids
}

func assertIDOrder(t *testing.T, got []*item.Item, want []string) {
	t.Helper()

	gotIDs := idsOf(got)
	if len(gotIDs) != len(want) {
		t.Fatalf("got %d beans %v, want %d beans %v", len(gotIDs), gotIDs, len(want), want)
	}
	for i := range want {
		if gotIDs[i] != want[i] {
			t.Fatalf("order mismatch at %d: got %v, want %v", i, gotIDs, want)
		}
	}
}

func TestIndexChildrenSorted(t *testing.T) {
	beans := []*item.Item{
		// status=scrapped -> last overall regardless of anything else.
		{ID: "b-task-zeta", Parent: "par1", Status: "scrapped", Priority: "normal", Type: "task", Title: "Zeta"},
		// status=in-progress -> first overall.
		{ID: "b-inprog", Parent: "par1", Status: "in-progress", Priority: "critical", Type: "bug", Title: "Omega"},
		// status=todo, priority=low, type=task.
		{ID: "b-task-mango", Parent: "par1", Status: "todo", Priority: "low", Type: "task", Title: "Mango"},
		// status=todo, priority="" (defaults to normal), type=task.
		{ID: "b-task-normal", Parent: "par1", Status: "todo", Priority: "", Type: "task", Title: "Normal-ish"},
		// status=todo, priority=critical, type=feature.
		{ID: "b-feat-banana", Parent: "par1", Status: "todo", Priority: "critical", Type: "feature", Title: "Banana"},
		// status=todo, priority=critical, type=epic, title differs only by case from b-epic-apple.
		{ID: "b-epic-banana", Parent: "par1", Status: "todo", Priority: "critical", Type: "epic", Title: "banana"},
		{ID: "b-epic-apple", Parent: "par1", Status: "todo", Priority: "critical", Type: "epic", Title: "Apple"},
		// unrelated parent, must not leak into par1's children.
		{ID: "b-other-child", Parent: "par2", Status: "todo", Priority: "critical", Type: "epic", Title: "Aaa"},
	}

	idx := NewIndex(beans)

	assertIDOrder(t, idx.Children["par1"], []string{
		"b-inprog",      // in-progress
		"b-epic-apple",  // todo, critical, epic, "Apple" < "banana" (case-insensitive)
		"b-epic-banana", // todo, critical, epic
		"b-feat-banana", // todo, critical, feature (type rank after epic)
		"b-task-normal", // todo, normal (empty priority default), task
		"b-task-mango",  // todo, low, task
		"b-task-zeta",   // scrapped
	})
}

func TestUnknownEnumValuesSortLast(t *testing.T) {
	beans := []*item.Item{
		// unrecognized status ("blocked") -> falls back to sort-last (rank
		// len(statusOrder)), so it must sort after "scrapped" (rank 4), the
		// last recognized status value.
		{ID: "b-blocked", Parent: "par1", Status: "blocked", Priority: "normal", Type: "task", Title: "Alpha"},
		{ID: "b-scrapped", Parent: "par1", Status: "scrapped", Priority: "normal", Type: "task", Title: "Alpha"},
	}

	idx := NewIndex(beans)

	assertIDOrder(t, idx.Children["par1"], []string{"b-scrapped", "b-blocked"})
}

// TestSortBeansExportedMatchesCanonicalTierOrder guards the I03-preparation
// export (bean bt-ms0k / bt-7jr8 T8-review): SortBeans must be the exact
// same flat order WithTag uses, usable by callers outside this package (E2 Task 1's
// Beziehungen section resolves Blocking/BlockedBy IDs into []*Bean itself
// and must not invent a second, parallel tie-break).
func TestSortBeansExportedMatchesCanonicalTierOrder(t *testing.T) {
	beans := []*item.Item{
		{ID: "b", Status: "todo", Priority: "normal", Type: "task", Title: "B"},
		{ID: "a", Status: "in-progress", Priority: "high", Type: "bug", Title: "A"},
	}
	SortBeans(beans)
	if beans[0].ID != "a" { // in-progress sorts before todo
		t.Fatalf("SortBeans order = %v, want a before b", beans)
	}
}

// TestManualOrderOnlyWithinSiblings: Order is a fractional index per parent, so
// siblings follow it, but lists across parents (SortBeans, WithTag) ignore it.
func TestManualOrderOnlyWithinSiblings(t *testing.T) {
	beans := []*item.Item{
		{ID: "p1", Status: "todo", Priority: "normal", Type: "epic", Title: "P1"},
		{ID: "p2", Status: "todo", Priority: "normal", Type: "epic", Title: "P2"},
		{ID: "k1", Parent: "p1", Status: "todo", Priority: "low", Type: "task", Title: "Z", Order: "a", Tags: []string{"x"}},
		{ID: "k2", Parent: "p1", Status: "todo", Priority: "critical", Type: "task", Title: "A", Order: "b", Tags: []string{"x"}},
		{ID: "k3", Parent: "p2", Status: "todo", Priority: "critical", Type: "task", Title: "B", Tags: []string{"x"}},
	}
	idx := NewIndex(beans)
	assertIDOrder(t, idx.Children["p1"], []string{"k1", "k2"})
	assertIDOrder(t, idx.WithTag("x"), []string{"k2", "k3", "k1"})
	SortBeans(beans)
	assertIDOrder(t, beans, []string{"k2", "k3", "p1", "p2", "k1"})
}

// TestComparatorOrdersLifecycleAndPriority guards the documented tier order
// through the shared Comparator, and that an empty priority counts as normal.
func TestComparatorOrdersLifecycleAndPriority(t *testing.T) {
	byStatus := Comparator(item.SortStatus)
	statuses := []string{"in-progress", "todo", "draft", "completed", "scrapped"}
	for i := 1; i < len(statuses); i++ {
		if byStatus(&item.Item{Status: statuses[i-1]}, &item.Item{Status: statuses[i]}) >= 0 {
			t.Fatalf("status %q must sort before %q", statuses[i-1], statuses[i])
		}
	}
	byPriority := Comparator(item.SortPriority)
	if byPriority(&item.Item{}, &item.Item{Priority: "normal"}) != 0 {
		t.Fatal(`empty priority must rank like "normal"`)
	}
	if !(byPriority(&item.Item{Priority: "critical"}, &item.Item{Priority: "high"}) < 0 &&
		byPriority(&item.Item{Priority: "high"}, &item.Item{}) < 0) {
		t.Fatal("priority tier order differs from the documented one")
	}
}

// --- Enum single source (E3 Task 1, bean bt-dlgk, design decision b):
// StatusValues/TypeValues/PriorityValues are the canonical ORDERED slices
// the box_filter_facets.go/box_menu_value.go menus both consume instead of
// re-hardcoding the beans enums; statusOrder/typeOrder/priorityOrder are
// DERIVED from them (position == rank), not maintained as a second,
// independently-ordered map. ---

func TestStatusValuesCanonicalTierOrder(t *testing.T) {
	want := []string{"in-progress", "todo", "draft", "completed", "scrapped"}
	if got := StatusValues(); !reflect.DeepEqual(got, want) {
		t.Fatalf("StatusValues() = %v, want %v", got, want)
	}
}

func TestTypeValuesCanonicalTierOrder(t *testing.T) {
	want := []string{"milestone", "epic", "bug", "feature", "task"}
	if got := TypeValues(); !reflect.DeepEqual(got, want) {
		t.Fatalf("TypeValues() = %v, want %v", got, want)
	}
}

func TestPriorityValuesCanonicalTierOrder(t *testing.T) {
	want := []string{"critical", "high", "normal", "low", "deferred"}
	if got := PriorityValues(); !reflect.DeepEqual(got, want) {
		t.Fatalf("PriorityValues() = %v, want %v", got, want)
	}
}

// TestValueSlicesAreDefensiveCopies guards that a caller mutating the
// returned slice can never corrupt the package-level canonical order for the
// next caller (StatusValues/TypeValues/PriorityValues each return a fresh
// copy).
func TestValueSlicesAreDefensiveCopies(t *testing.T) {
	StatusValues()[0] = "mutated"
	if StatusValues()[0] != "in-progress" {
		t.Fatal("caller mutation of StatusValues()'s returned slice leaked into the next call")
	}
	TypeValues()[0] = "mutated"
	if TypeValues()[0] != "milestone" {
		t.Fatal("caller mutation of TypeValues()'s returned slice leaked into the next call")
	}
	PriorityValues()[0] = "mutated"
	if PriorityValues()[0] != "critical" {
		t.Fatal("caller mutation of PriorityValues()'s returned slice leaked into the next call")
	}
}

// TestSortFollowsValueSlices is the Single-Source-Guard: the order the
// Comparator gives status, priority and type MUST be the position in the
// exported ordered slices, or the two could drift into two competing
// "canonical" orders.
func TestSortFollowsValueSlices(t *testing.T) {
	for name, tc := range map[string]struct {
		values []string
		set    func(*item.Item, string)
		key    string
	}{
		"status":   {StatusValues(), func(b *item.Item, v string) { b.Status = v }, item.SortStatus},
		"priority": {PriorityValues(), func(b *item.Item, v string) { b.Priority = v }, item.SortPriority},
		"type":     {TypeValues(), func(b *item.Item, v string) { b.Type = v }, item.SortDefaultFlat},
	} {
		cmp := Comparator(tc.key)
		for i := 1; i < len(tc.values); i++ {
			lo, hi := &item.Item{Title: "t"}, &item.Item{Title: "t"}
			tc.set(lo, tc.values[i-1])
			tc.set(hi, tc.values[i])
			if cmp(lo, hi) >= 0 {
				t.Fatalf("%s %q must sort before %q", name, tc.values[i-1], tc.values[i])
			}
		}
	}
}

func TestWithTagToReview(t *testing.T) {
	beans := []*item.Item{
		{ID: "tag-a", Status: "todo", Priority: "normal", Type: "task", Title: "Alpha", Tags: []string{"to-review", "misc"}},
		{ID: "tag-b", Status: "todo", Priority: "normal", Type: "task", Title: "Bravo", Tags: []string{"misc"}},
		{ID: "tag-c", Status: "in-progress", Priority: "normal", Type: "task", Title: "Charlie", Tags: []string{"to-review"}},
		{ID: "tag-d", Status: "todo", Priority: "normal", Type: "task", Title: "Delta"},
	}

	idx := NewIndex(beans)

	// Status order: in-progress (0) before todo (1).
	assertIDOrder(t, idx.WithTag("to-review"), []string{"tag-c", "tag-a"})
}
