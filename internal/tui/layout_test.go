package tui

// layout_test.go — the v / shift+v layout cycle (layout.go): order, wrap,
// what each layout renders, focus on layout change, Roadmap and Ready.

import (
	"fmt"
	"strings"
	"testing"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"
	"github.com/charmbracelet/x/ansi"

	"github.com/rierek/lif/pkg/item"
)

const (
	detailMarker = "─ Title" // top border of the box-form Title box (Detail pane)
	layoutW      = 100
	layoutH      = 30
)

var cycleOrder = []layoutMode{layoutRoadmap, layoutFilter, layoutFilterDetail, layoutDetail}

// layoutModels returns a Roadmap model and a Ready model, both sized and
// focused on a bean, in layout l.
func layoutModels(t *testing.T, l layoutMode) map[string]model {
	t.Helper()
	roadmap := fixtureModel(t, fixtureBeans())
	roadmap = step(t, roadmap, tea.WindowSizeMsg{Width: layoutW, Height: layoutH})
	roadmap = focusBean(roadmap, "tk-2")

	ready := readyBeansModel(t)
	ready.view = viewReady
	ready = step(t, ready, tea.WindowSizeMsg{Width: layoutW, Height: layoutH})
	ready.readyList.setLen(len(ready.readyVisible()))

	out := map[string]model{"roadmap": roadmap.setLayout(l), "ready": ready.setLayout(l)}
	return out
}

func TestLayoutStartsRoadmapAndVChangesIt(t *testing.T) {
	m := step(t, newModel(nil, "/tmp/bt-fixture-repo"), beansLoadedMsg{beans: fixtureBeans()})
	if m.layout != layoutRoadmap {
		t.Fatalf("start layout = %v, want layoutRoadmap", m.layout)
	}
	before := m.View()
	m = step(t, m, runeMsg('v'))
	if m.layout == layoutRoadmap || m.View() == before {
		t.Fatal("v in the start layout must change the layout and the screen")
	}
}

func TestLayoutCycleForwardAndBackwardWrap(t *testing.T) {
	for name, m := range layoutModels(t, layoutRoadmap) {
		t.Run(name, func(t *testing.T) {
			f := m
			for i := 1; i <= len(cycleOrder); i++ {
				f = step(t, f, runeMsg('v'))
				if want := cycleOrder[i%len(cycleOrder)]; f.layout != want {
					t.Fatalf("v #%d: layout = %v, want %v", i, f.layout, want)
				}
			}
			b := m
			for i := 1; i <= len(cycleOrder); i++ {
				b = step(t, b, runeMsg('V'))
				if want := cycleOrder[(len(cycleOrder)-i)%len(cycleOrder)]; b.layout != want {
					t.Fatalf("shift+v #%d: layout = %v, want %v", i, b.layout, want)
				}
			}
		})
	}
}

func TestLayoutRendersFilterBarAndDetailPerLayout(t *testing.T) {
	cases := []struct {
		l              layoutMode
		filter, detail bool
	}{
		{layoutRoadmap, false, false},
		{layoutFilter, true, false},
		{layoutFilterDetail, true, true},
		{layoutDetail, false, true},
	}
	for _, c := range cases {
		for name, m := range layoutModels(t, c.l) {
			out := ansi.Strip(m.View())
			bar := strings.SplitN(ansi.Strip(m.filterBar(layoutW-2)), "\n", 2)[0]
			if got := strings.Contains(out, bar); got != c.filter {
				t.Errorf("%s layout %v: filter bar shown = %v, want %v", name, c.l, got, c.filter)
			}
			if got := strings.Contains(out, detailMarker); got != c.detail {
				t.Errorf("%s layout %v: detail shown = %v, want %v", name, c.l, got, c.detail)
			}
		}
	}
}

// TestLayoutFitsOuterFrame guards QA-12: every layout mode at the smallest
// supported terminal keeps the whole outer frame on screen.
func TestLayoutFitsOuterFrame(t *testing.T) {
	for _, l := range cycleOrder {
		models := layoutModels(t, l)
		flat := models["roadmap"]
		flat.flatView = true
		models["flat"] = flat
		for name, m := range models {
			m = step(t, m, tea.WindowSizeMsg{Width: fitW, Height: fitH})
			lines := strings.Split(ansi.Strip(m.View()), "\n")
			if len(lines) != fitH {
				t.Fatalf("%s layout %v: View() has %d lines, want %d", name, l, len(lines), fitH)
			}
			if !strings.HasPrefix(lines[0], "╭") || !strings.HasPrefix(lines[fitH-1], "╰") {
				t.Errorf("%s layout %v: outer border cut: %q ... %q", name, l, lines[0], lines[fitH-1])
			}
			for i, line := range lines {
				if w := lipgloss.Width(line); w > fitW {
					t.Errorf("%s layout %v: line %d width = %d, want <= %d", name, l, i, w, fitW)
				}
			}
		}
	}
}

func TestLayoutChangeMovesFocusIntoShownRegion(t *testing.T) {
	cases := []struct {
		name            string
		from            layoutMode
		focusDetail     bool
		key             rune
		to              layoutMode
		wantDetailFocus bool
	}{
		{"detail-pane focus, next to detail layout", layoutFilterDetail, true, 'v', layoutDetail, true},
		{"list focus, next to detail layout", layoutFilterDetail, false, 'v', layoutDetail, true},
		{"detail layout wraps to roadmap", layoutDetail, true, 'v', layoutRoadmap, false},
		{"back from split with detail focus", layoutFilterDetail, true, 'V', layoutFilter, false},
		{"roadmap back to detail layout", layoutRoadmap, false, 'V', layoutDetail, true},
		{"split keeps list focus", layoutFilter, false, 'v', layoutFilterDetail, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m := layoutModels(t, c.from)["roadmap"]
			m.detailFocus = c.focusDetail
			m = step(t, m, runeMsg(c.key))
			if m.layout != c.to || m.detailFocus != c.wantDetailFocus {
				t.Fatalf("layout=%v detailFocus=%v, want %v/%v", m.layout, m.detailFocus, c.to, c.wantDetailFocus)
			}
		})
	}
}

func TestTabAndShiftTabNeverChangeLayout(t *testing.T) {
	for _, l := range cycleOrder {
		m := layoutModels(t, l)["roadmap"]
		for _, k := range []tea.KeyType{tea.KeyTab, tea.KeyShiftTab} {
			if got := step(t, m, keyMsg(k)); got.layout != l {
				t.Fatalf("layout %v: %v changed the layout to %v", l, k, got.layout)
			}
		}
	}
}

func TestKeyDIsUnbound(t *testing.T) {
	for _, g := range keys.helpGroups() {
		for _, b := range g.bindings {
			for _, k := range b.Keys() {
				if k == "D" {
					t.Fatalf("help group %q still binds D", g.title)
				}
			}
		}
	}
	m := layoutModels(t, layoutRoadmap)["roadmap"]
	if got := step(t, m, runeMsg('D')); got.layout != layoutRoadmap {
		t.Fatalf("D changed the layout to %v", got.layout)
	}
}

func TestLayoutKeysIgnoredInLobby(t *testing.T) {
	m := fixtureModel(t, fixtureBeans())
	m.view = viewLobby
	want := m.layout
	if got := step(t, m, runeMsg('v')); got.layout != want {
		t.Fatalf("v in the Lobby changed the layout to %v", got.layout)
	}
}

func TestLayoutDetailHoldsFocusOnEsc(t *testing.T) {
	m := layoutModels(t, layoutDetail)["roadmap"]
	m = step(t, m, keyMsg(tea.KeyEsc))
	if !m.detailFocus {
		t.Fatal("esc in layoutDetail dropped Detail focus: keys would reach the hidden list")
	}
}

// TestFramesFitAt80x12 guards GEN-1 on a short terminal: every list frame
// keeps to 12 rows, and the lobby gives up its logo first.
func TestFramesFitAt80x12(t *testing.T) {
	check := func(name string, m model) {
		t.Helper()
		lines := strings.Split(m.View(), "\n")
		if len(lines) > 12 {
			t.Errorf("%s: View() has %d lines, want <= 12:\n%s", name, len(lines), ansi.Strip(m.View()))
		}
		for i, line := range lines {
			if w := lipgloss.Width(line); w > 80 {
				t.Errorf("%s: line %d width = %d, want <= 80", name, i, w)
			}
		}
	}
	for _, l := range cycleOrder {
		for name, m := range layoutModels(t, l) {
			check(fmt.Sprintf("%s layout %v", name, l), step(t, m, tea.WindowSizeMsg{Width: 80, Height: 12}))
		}
	}

	lobby := fitModel(t)
	lobby.view = viewLobby
	lobby.settings.Repos = []string{"/a/one", "/a/two", "/a/three", "/a/four", "/a/five"}
	lobby.repoList.setLen(len(lobby.settings.Repos))
	logo := homeLogoLines[len(homeLogoLines)-1]
	if !strings.Contains(ansi.Strip(lobby.View()), logo) {
		t.Error("lobby at 80x24 lost its logo")
	}
	short := step(t, lobby, tea.WindowSizeMsg{Width: 80, Height: 12})
	check("lobby", short)
	if strings.Contains(ansi.Strip(short.View()), logo) {
		t.Error("lobby at 80x12 still draws the logo")
	}
}

// TestFilterBarGivesWayOnShortTerminals: at 80x12 the list shows rows instead
// of the filter bar, an active filter stays visible, the bar shows itself
// while it has the focus, and a taller terminal brings it back.
func TestFilterBarGivesWayOnShortTerminals(t *testing.T) {
	const bar = "─ Archive ─"
	var items []*item.Item
	var ids []string
	for i := range 6 {
		ids = append(ids, fmt.Sprintf("tk-%d", i))
		items = append(items, &item.Item{ID: ids[i], Title: fmt.Sprintf("Row%d", i), Status: "todo", Type: "task", Priority: "normal"})
	}
	// The Roadmap spends one of its three rows on the "Unscheduled" group.
	rows := map[string]int{"roadmap": 2, "flat": 3, "ready": 3}
	views := map[string]func(model) model{
		"roadmap": func(m model) model { return m.showView(viewRoadmapRepo, false) },
		"flat":    func(m model) model { return m.showView(viewRoadmapRepo, true) },
		"ready":   func(m model) model { return m.showView(viewReady, false) },
	}
	for name, show := range views {
		for _, l := range []layoutMode{layoutFilter, layoutFilterDetail} {
			for _, unwatched := range []bool{false, true} {
				m := show(readyModel(t, items, ids...).setLayout(l))
				m.watchUnavailable = unwatched
				m = step(t, m, tea.WindowSizeMsg{Width: 80, Height: 12})
				view := func(state string, m model, wantBar bool) string {
					t.Helper()
					out := ansi.Strip(m.View())
					id := fmt.Sprintf("%s layout %v unwatched %v, %s", name, l, unwatched, state)
					if h := lipgloss.Height(out); h > 12 {
						t.Errorf("%s: %d rows, want <= 12", id, h)
					}
					if got := strings.Contains(out, bar); got != wantBar {
						t.Errorf("%s: filter bar drawn = %v, want %v", id, got, wantBar)
					}
					if unwatched && !strings.Contains(out, "watch unavailable") {
						t.Errorf("%s: watch notice missing", id)
					}
					return out
				}

				out := view("list", m, false)
				for i := range rows[name] {
					if !strings.Contains(out, fmt.Sprintf("Row%d", i)) {
						t.Errorf("%s layout %v unwatched %v: row %d not shown:\n%s", name, l, unwatched, i, out)
					}
				}
				focused := step(t, m, runeMsg('f'))
				view("filter focused", focused, true)
				view("after esc", step(t, focused, keyMsg(tea.KeyEsc)), false)
				menu := step(t, focused, keyMsg(tea.KeyEnter))
				if _, y, _, h := menu.filterMenuRect(); menu.overlay != overlayFilterMenu || y+h > 12 {
					t.Errorf("%s layout %v: value menu ends at row %d of 12", name, l, y+h)
				}

				filtered := m
				filtered.filterStatus = map[string]bool{"todo": true}
				filtered.showArchived = true
				out = view("filtered", filtered, false)
				if !strings.Contains(out, "St:todo") || !strings.Contains(out, "archive") {
					t.Errorf("%s layout %v: active filter not shown:\n%s", name, l, out)
				}

				tall := step(t, m, tea.WindowSizeMsg{Width: 80, Height: 24})
				if !strings.Contains(ansi.Strip(tall.View()), bar) {
					t.Errorf("%s layout %v: filter bar not restored at 24 rows", name, l)
				}
			}
		}
	}
}

// TestWavesAndTagsFitAt80x12: the waves board shows the focused card whole and
// both pages keep to 12 rows, also with the watch notice.
func TestWavesAndTagsFitAt80x12(t *testing.T) {
	for _, unwatched := range []bool{false, true} {
		check := func(name string, m model, want ...string) {
			t.Helper()
			m.watchUnavailable = unwatched
			out := ansi.Strip(step(t, m, tea.WindowSizeMsg{Width: 80, Height: 12}).View())
			if h := lipgloss.Height(out); h > 12 {
				t.Errorf("%s unwatched %v: %d rows, want <= 12", name, unwatched, h)
			}
			if unwatched {
				want = append(want, "watch unavailable")
			}
			for _, w := range want {
				if !strings.Contains(out, w) {
					t.Errorf("%s unwatched %v: %q not shown:\n%s", name, unwatched, w, out)
				}
			}
		}

		// The card is a box: its title and its bottom border must both show.
		waves := openWavesOn(t, wavesModel(t), "k-a")
		check("waves", waves, "Milestone W", "╰─ k-a1 ─")

		tags, _ := fixtureModel(t, manyBeans()).openTagManagementPage()
		check("tags", tags.(model), "tag00", "tag02")
	}
}
