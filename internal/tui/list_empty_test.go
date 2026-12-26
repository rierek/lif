package tui

import (
	"strings"
	"testing"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/x/ansi"

	"github.com/rierek/lif/pkg/item"
)

// Tree, flat list and Ready name their empty state and the next step.
func TestListsNameTheirEmptyState(t *testing.T) {
	create, clear, list := rebindKeys(t).Create, keys.FilterClear, keys.FlatList
	create.SetHelp("ctrl+x", "create")
	keys.Create = create
	noReady := "(nothing is ready -- " + list.Help().Key + ": all items)"
	searched := fixtureModel(t, fixtureBeans())
	searched.searchQuery, searched.searchPrefixRest = "nope", "nope"

	loading := newModel(nil, "/tmp/bt-fixture-repo")
	empty := fixtureModel(t, nil)
	filtered := fixtureModel(t, fixtureBeans())
	filtered.filterTag = map[string]bool{"nope": true}
	done := fixtureModel(t, []*item.Item{{ID: "a", Title: "A", Status: "completed", Type: "task", Priority: "normal"}})

	for _, c := range []struct {
		name string
		m    model
		want string
		// Ready says nothing about open items when none is ready.
		ready string
	}{
		{"first load", loading, "(loading…)", "(loading…)"},
		{"empty store", empty, "(no items yet -- ctrl+x: create one)", "(no items yet -- ctrl+x: create one)"},
		{"filter hides all", filtered, "the filter hides all items, " + clear.Help().Key + ": clear", "the filter hides all items"},
		{"search hides all", searched, "the filter hides all items, " + keys.Back.Help().Key + ": clear", "the filter hides all items"},
		{"only done items", done, "(no open items -- ctrl+x: create one)", noReady},
	} {
		for _, view := range []string{"tree", "flat", "ready"} {
			m := step(t, c.m, tea.WindowSizeMsg{Width: 100, Height: 30})
			m = m.setLayout(layoutRoadmap)
			m.flatView = view == "flat"
			want := c.want
			if view == "ready" {
				m.view, want = viewReady, c.ready
			}
			// The list is the full width here, so the hint stays on one line.
			if out := ansi.Strip(m.View()); !strings.Contains(out, want) {
				t.Errorf("%s, %s: %q missing:\n%s", c.name, view, want, out)
			}
		}
	}
}
