package item

import (
	"slices"
	"testing"
)

// Items equal in every sort key must come out in ID order, not map order.
func TestSortByStatusPriorityAndTypeTiesEndOnID(t *testing.T) {
	for run := 0; run < 50; run++ {
		items := []*Item{
			{ID: "c", Title: "Same", Status: "todo"},
			{ID: "a", Title: "same", Status: "todo"},
			{ID: "b", Title: "SAME", Status: "todo"},
		}
		SortByStatusPriorityAndType(items, []string{"todo"}, []string{"normal"}, []string{"task"})
		got := []string{items[0].ID, items[1].ID, items[2].ID}
		if !slices.Equal(got, []string{"a", "b", "c"}) {
			t.Fatalf("run %d: order = %v, want [a b c]", run, got)
		}
	}
}
