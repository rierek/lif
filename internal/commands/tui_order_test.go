package commands

import (
	"slices"
	"testing"

	"github.com/rierek/lif/internal/tui/data"
	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

// TestTUIAndListShowSiblingsInTheSameOrder: the children the TUI shows under a
// parent stand in the order of `lif list`, for a manual order, for equal order
// keys and for items without one.
func TestTUIAndListShowSiblingsInTheSameOrder(t *testing.T) {
	child := func(id, order, title, status, priority string) *item.Item {
		return &item.Item{ID: id, Parent: "ep", Order: order, Title: title, Status: status, Priority: priority, Type: "task"}
	}
	siblings := []*item.Item{
		child("none-b", "", "Beta", "todo", "normal"),
		child("none-a", "", "alpha", "todo", "normal"),
		child("none-high", "", "Zulu", "todo", "high"),
		child("tie-z", "c", "Zulu", "todo", "normal"),
		child("tie-a", "c", "alpha", "todo", "normal"),
		child("second", "b", "Alpha", "todo", "normal"),
		child("first", "a", "Zulu", "todo", "low"),
		child("running", "", "Omega", "in-progress", "normal"),
	}
	want := []string{"running", "first", "second", "tie-a", "tie-z", "none-high", "none-a", "none-b"}
	ids := func(items []*item.Item) (out []string) {
		for _, it := range items {
			out = append(out, it.ID)
		}
		return out
	}

	listed := slices.Clone(siblings)
	sortItems(listed, "", false, config.Default())
	if got := ids(listed); !slices.Equal(got, want) {
		t.Errorf("lif list order = %v, want %v", got, want)
	}
	if got := ids(data.NewIndex(siblings).Children["ep"]); !slices.Equal(got, want) {
		t.Errorf("TUI order = %v, want %v", got, want)
	}
}
