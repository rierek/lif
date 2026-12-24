package itemcore

import (
	"slices"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

// m > e > f > t, t2; e2 > f2; e3 is scrapped.
func eligibleFixture(t *testing.T) *Core {
	t.Helper()
	core, _ := setupTestCore(t)
	t.Cleanup(func() { core.Close() })
	for _, b := range []*item.Item{
		{ID: "m", Slug: "m", Title: "M", Type: "milestone"},
		{ID: "e", Slug: "e", Title: "E", Type: "epic", Parent: "m"},
		{ID: "f", Slug: "f", Title: "F", Type: "feature", Parent: "e"},
		{ID: "t", Slug: "t", Title: "T", Type: "task", Parent: "f"},
		{ID: "t2", Slug: "t2", Title: "T2", Type: "task", Parent: "f"},
		{ID: "e2", Slug: "e2", Title: "E2", Type: "epic"},
		{ID: "f2", Slug: "f2", Title: "F2", Type: "feature", Parent: "e2"},
		{ID: "e3", Slug: "e3", Title: "E3", Type: "epic", Status: "scrapped"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	return core
}

func allowedIDs(core *Core, allows func(*item.Item) bool) []string {
	var ids []string
	for _, b := range core.All() {
		if allows(b) {
			ids = append(ids, b.ID)
		}
	}
	slices.Sort(ids)
	return ids
}

func TestParentRule(t *testing.T) {
	core := eligibleFixture(t)
	cases := []struct {
		name  string
		ids   []string
		types []string
		want  []string
	}{
		// Epics and milestones rank above a feature; e3 is scrapped, f's own parent stays eligible.
		{"one feature", []string{"f"}, []string{"feature"}, []string{"e", "e2", "m"}},
		// A task may sit under a feature too, but not under its own subtree: m holds everything.
		{"descendants and self out", []string{"m"}, []string{"task"}, []string{"e2", "f2"}},
		{"item itself out", []string{"f"}, []string{"task"}, []string{"e", "e2", "f2", "m"}},
		// Feature and task together: the types both accept.
		{"two types intersect", []string{"f", "t"}, []string{"feature", "task"}, []string{"e", "e2", "m"}},
		{"new item of a type", nil, []string{"feature"}, []string{"e", "e2", "m"}},
		{"type without a parent", nil, []string{"milestone"}, nil},
	}
	for _, c := range cases {
		rule := core.ParentRule(c.ids, c.types)
		if got := allowedIDs(core, rule.Allows); !slices.Equal(got, c.want) {
			t.Errorf("%s: eligible = %v, want %v", c.name, got, c.want)
		}
	}
}

func TestLinkRule(t *testing.T) {
	core := eligibleFixture(t)
	cases := []struct {
		id   string
		want []string
	}{
		// Not itself, not below it (t, t2), not above it (e, m); a scrapped item stays a valid target.
		{"f", []string{"e2", "e3", "f2"}},
		{"m", []string{"e2", "e3", "f2"}},
		{"t", []string{"e2", "e3", "f2", "t2"}},
		{"", []string{"e", "e2", "e3", "f", "f2", "m", "t", "t2"}},
	}
	for _, c := range cases {
		if got := allowedIDs(core, core.LinkRule(c.id).Allows); !slices.Equal(got, c.want) {
			t.Errorf("LinkRule(%q) allows %v, want %v", c.id, got, c.want)
		}
	}
}
