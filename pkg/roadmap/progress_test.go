package roadmap

import (
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

// progressConfig adds what the progress rule treats specially: a second
// archive status and a container type kept off the roadmap.
func progressConfig() *config.Config {
	cfg := config.Default()
	archive, hidden := true, false
	cfg.Statuses = []config.StatusOverride{{Name: "released", Archive: &archive}}
	cfg.Types = []config.TypeOverride{{Name: "bucket", Rank: new(2), Roadmap: &hidden}}
	return cfg
}

func TestContainerProgressRule(t *testing.T) {
	cfg := progressConfig()
	items := []*item.Item{
		{ID: "m", Type: "milestone", Status: "todo"},
		{ID: "e", Type: "epic", Status: "released", Parent: "m"},
		{ID: "t1", Type: "task", Status: "completed", Parent: "e"},
		{ID: "t2", Type: "task", Status: "scrapped", Parent: "e"},
		{ID: "t3", Type: "task", Status: "todo", Parent: "e"},
		{ID: "b", Type: "bucket", Status: "todo", Parent: "m"},
		{ID: "t4", Type: "task", Status: "completed", Parent: "b"},
		{ID: "empty", Type: "epic", Status: "todo"},
		{ID: "leaf", Type: "task", Status: "todo"},
		{ID: "sub", Type: "task", Status: "completed", Parent: "leaf"},
	}

	got := map[string][3]int{}
	for _, p := range ContainerProgress(cfg, items) {
		got[p.ID] = [3]int{p.Completed, p.Total, p.Percent()}
	}
	want := map[string][3]int{
		"m":     {2, 3, 66}, // e, t1, t3; not m, not scrapped t2, not the hidden b and t4
		"e":     {1, 2, 50},
		"b":     {1, 1, 100}, // a hidden root counts its own content
		"empty": {0, 0, 0},
		"leaf":  {1, 1, 100}, // a leaf type with a child holds work
	}
	if len(got) != len(want) {
		t.Errorf("ContainerProgress() holds %v, want the items %v", got, want)
	}
	for id, w := range want {
		if got[id] != w {
			t.Errorf("progress of %s = %v (completed, total, percent), want %v", id, got[id], w)
		}
	}
}

func TestBelowEndsOnAParentCycle(t *testing.T) {
	items := []*item.Item{
		{ID: "a", Type: "epic", Parent: "b"},
		{ID: "b", Type: "epic", Parent: "a"},
		{ID: "self", Type: "epic", Parent: "self"},
	}
	idx := ChildrenIndex(items)
	for id, want := range map[string]int{"a": 1, "b": 1, "self": 0} {
		if got := len(Below(config.Default(), id, idx)); got != want {
			t.Errorf("Below(%s) holds %d items, want %d", id, got, want)
		}
	}
}
