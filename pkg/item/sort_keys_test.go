package item

import (
	"slices"
	"testing"
	"time"
)

func ids(items []*Item) []string {
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.ID
	}
	return out
}

func TestSorterKeys(t *testing.T) {
	t1 := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	t2 := t1.Add(time.Hour)
	s := NewSorter([]string{"todo", "done"}, []string{"high", "normal", "low"}, []string{"task"}, "normal")
	tests := []struct {
		key   string
		desc  bool
		items []*Item
		want  []string
	}{
		{SortCreated, false, []*Item{{ID: "a"}, {ID: "b", CreatedAt: &t1}, {ID: "c", CreatedAt: &t2}}, []string{"c", "b", "a"}},
		{SortUpdated, false, []*Item{{ID: "b", UpdatedAt: &t1}, {ID: "a", UpdatedAt: &t1}}, []string{"a", "b"}},
		{SortTitle, false, []*Item{{ID: "a", Title: "b"}, {ID: "c", Title: "A"}, {ID: "b", Title: "a"}}, []string{"b", "c", "a"}},
		{SortPriority, false, []*Item{{ID: "a", Priority: "low"}, {ID: "b"}, {ID: "c", Priority: "high"}}, []string{"c", "b", "a"}},
		{SortStatus, false, []*Item{{ID: "a", Status: "ghost"}, {ID: "b", Status: "done"}, {ID: "c", Status: "todo"}}, []string{"c", "b", "a"}},
		{SortID, true, []*Item{{ID: "a"}, {ID: "b"}}, []string{"b", "a"}},
		{SortOrder, false, []*Item{{ID: "a", Parent: "p"}, {ID: "b", Parent: "p", Order: "a"}, {ID: "c", Parent: "q", Order: "a"}}, []string{"b", "a", "c"}},
		// default: manual order beats priority; equal titles end on the ID.
		{SortDefault, false, []*Item{
			{ID: "z", Status: "todo", Title: "T", Priority: "high"},
			{ID: "y", Status: "todo", Title: "T", Order: "b"},
			{ID: "x", Status: "todo", Title: "T", Order: "a"},
			{ID: "w", Status: "todo", Title: "T", Priority: "high"},
		}, []string{"x", "y", "w", "z"}},
		// flat default: no manual order, so priority decides across parents.
		{SortDefaultFlat, false, []*Item{
			{ID: "c", Status: "todo", Title: "T", Order: "a", Parent: "p"},
			{ID: "b", Status: "todo", Title: "T", Priority: "high", Parent: "q"},
			{ID: "a", Status: "todo", Title: "T", Priority: "high", Parent: "r", Order: "z"},
		}, []string{"a", "b", "c"}},
	}
	for _, tt := range tests {
		got := slices.Clone(tt.items)
		s.Sort(got, tt.key, tt.desc)
		if !slices.Equal(ids(got), tt.want) {
			t.Errorf("key %q desc=%v = %v, want %v", tt.key, tt.desc, ids(got), tt.want)
		}
	}
}

func TestNewSorterEmptyDefaultPriorityIsNormal(t *testing.T) {
	items := []*Item{{ID: "a", Priority: "low"}, {ID: "b"}, {ID: "c", Priority: "high"}}
	NewSorter(nil, []string{"high", "normal", "low"}, nil, "").Sort(items, SortPriority, false)
	if got := ids(items); !slices.Equal(got, []string{"c", "b", "a"}) {
		t.Errorf("order = %v, want [c b a]", got)
	}
}

func TestListedDefault(t *testing.T) {
	for _, tt := range []struct {
		list []string
		want string
		got  string
	}{
		{[]string{"high", "normal", "low"}, "low", "low"},
		{[]string{"high", "normal", "low"}, "ghost", "normal"},
		{[]string{"high", "normal", "low"}, "", "normal"},
		{[]string{"urgent", "later"}, "ghost", "urgent"},
		{nil, "ghost", "normal"},
	} {
		if got := listedDefault(tt.list, tt.want); got != tt.got {
			t.Errorf("listedDefault(%v, %q) = %q, want %q", tt.list, tt.want, got, tt.got)
		}
	}
}
