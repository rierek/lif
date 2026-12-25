package tui

// layout_test.go — the v / shift+v layout cycle (layout.go): order, wrap,
// what each layout renders, focus on layout change, Roadmap and Ready.

import (
	"fmt"
	"slices"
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
// of the filter bar, an active filter stays visible, the bar shows itself in
// one line while it has the focus, and a taller terminal brings it back.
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
				if !strings.Contains(view("filter focused", focused, false), "▸Type") {
					t.Errorf("%s layout %v: focused bar not shown", name, l)
				}
				view("after esc", step(t, focused, keyMsg(tea.KeyEsc)), false)
				menu := step(t, focused, keyMsg(tea.KeyEnter))
				if _, y, _, h := menu.filterMenuRect(); menu.overlay != overlayFilterMenu || y+h > 12 {
					t.Errorf("%s layout %v: value menu ends at row %d of 12", name, l, y+h)
				}

				filtered := m
				filtered.filterStatus = map[string]bool{"todo": true}
				filtered.showArchived = true
				out = view("filtered", filtered, false)
				if !strings.Contains(out, "1 filter · archive") {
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

// TestHiddenFilterBarCountsFilters: the search line starts with the number of
// active filters and the archive mark, so a cut line drops no filter unseen.
func TestHiddenFilterBarCountsFilters(t *testing.T) {
	for _, tc := range []struct {
		layout        layoutMode
		width, height int
	}{{layoutFilterDetail, 80, 12}, {layoutFilter, 44, 24}} {
		m := step(t, fixtureModel(t, fixtureBeans()).setLayout(tc.layout), tea.WindowSizeMsg{Width: tc.width, Height: tc.height})
		m.filterStatus = map[string]bool{"todo": true, "in-progress": true}
		m.filterType = map[string]bool{"task": true}
		m.filterPriority = map[string]bool{"high": true}
		m.showArchived = true
		if out := ansi.Strip(m.View()); !strings.Contains(out, "3 filters · archive") {
			t.Errorf("%dx%d: filter count and archive mark missing:\n%s", tc.width, tc.height, out)
		}
	}
}

// TestFilterBarGivesWayOnNarrowTerminals: below the width of its five fields
// the bar is hidden, shows only the focused field while it has the focus, and
// the frame keeps the terminal size.
func TestFilterBarGivesWayOnNarrowTerminals(t *testing.T) {
	for _, w := range []int{27, 40, 45} {
		for _, h := range []int{12, 24} {
			m := step(t, fixtureModel(t, fixtureBeans()).setLayout(layoutFilter), tea.WindowSizeMsg{Width: w, Height: h})
			view := func(state string, m model, fields ...string) {
				t.Helper()
				out := ansi.Strip(m.View())
				if gw, gh := lipgloss.Width(out), lipgloss.Height(out); gw > w || gh > m.height {
					t.Errorf("%dx%d %s: frame is %dx%d:\n%s", w, h, state, gw, gh, out)
				}
				for _, f := range []string{"Type", "Status", "Archive"} {
					// Boxed, or the one-line bar of a short terminal.
					got := strings.Contains(out, "─ "+f+" ─") || strings.Contains(out, "▸"+f+" ")
					if want := slices.Contains(fields, f); got != want {
						t.Errorf("%dx%d %s: %q drawn = %v, want %v:\n%s", w, h, state, f, got, want, out)
					}
				}
			}
			view("list", m)
			focused := step(t, m, runeMsg('f'))
			view("first field", focused, "Type")
			view("next field", step(t, focused, keyMsg(tea.KeyRight)), "Status")
			// The open menu may cover its field.
			menu := step(t, focused, keyMsg(tea.KeyEnter))
			if out := menu.View(); menu.overlay != overlayFilterMenu || lipgloss.Width(out) > w || lipgloss.Height(out) > h {
				t.Errorf("%dx%d menu: frame is %dx%d", w, h, lipgloss.Width(out), lipgloss.Height(out))
			}
			x, y, _ := filterBarOrigin(focused)
			if facet, ok := filterBarHit(focused, tea.MouseMsg{X: x + 2, Y: y + focused.filterRows()/2}); !ok || facet != "type" {
				t.Errorf("%dx%d: click on the field = %q, %v, want type", w, h, facet, ok)
			}
		}
	}
	wide := step(t, fixtureModel(t, fixtureBeans()).setLayout(layoutFilter), tea.WindowSizeMsg{Width: 46, Height: 24})
	if out := ansi.Strip(wide.View()); !strings.Contains(out, "─ Ar ─") || lipgloss.Width(out) > 46 {
		t.Errorf("46 columns: the whole bar should fit:\n%s", out)
	}
}

// TestShortTerminalRows: below 20 rows a title takes one line, so a split list
// leaves no row blank while items are left out; a focused filter bar below 15
// rows still shows three items.
func TestShortTerminalRows(t *testing.T) {
	var items []*item.Item
	var ids []string
	for i := range 6 {
		ids = append(ids, fmt.Sprintf("tk-%d", i))
		items = append(items, &item.Item{ID: ids[i], Title: fmt.Sprintf("Row%d has a title that is far too long for a narrow pane", i), Status: "todo", Type: "task", Priority: "normal"})
	}
	rows := func(t *testing.T, m model, n int) {
		t.Helper()
		out := ansi.Strip(m.View())
		if h := lipgloss.Height(out); h > m.height {
			t.Errorf("%d rows, want <= %d:\n%s", h, m.height, out)
		}
		for i := range n {
			if !strings.Contains(out, fmt.Sprintf("Row%d", i)) {
				t.Errorf("row %d not shown:\n%s", i, out)
			}
		}
	}
	for name, show := range map[string]func(model) model{
		"roadmap": func(m model) model { return m.showView(viewRoadmapRepo, false) },
		"flat":    func(m model) model { return m.showView(viewRoadmapRepo, true) },
		"ready":   func(m model) model { return m.showView(viewReady, false) },
	} {
		// The Roadmap spends one row on the "Unscheduled" group.
		group := 0
		if name == "roadmap" {
			group = 1
		}
		for _, l := range []layoutMode{layoutRoadmap, layoutFilter, layoutFilterDetail} {
			t.Run(fmt.Sprintf("%s layout %v", name, l), func(t *testing.T) {
				m := show(readyModel(t, items, ids...).setLayout(l))
				m.watchUnavailable = true
				m = step(t, m, tea.WindowSizeMsg{Width: 80, Height: 15})
				// 15 rows: eight list lines (five below a boxed bar) after the
				// search line.
				want := map[bool]int{false: 6, true: 3}[l.hasFilter()]
				rows(t, m, want-group)
				if !l.hasFilter() {
					return
				}
				for _, h := range []int{12, 14} {
					focused := step(t, step(t, m, tea.WindowSizeMsg{Width: 80, Height: h}), runeMsg('f'))
					rows(t, focused, 3-group)
					out := ansi.Strip(focused.View())
					if !strings.Contains(out, "▸Type (any)") || !strings.Contains(out, "Archive hidden") || strings.Contains(out, "⌕") {
						t.Errorf("height %d: want the one-line bar and no search line:\n%s", h, out)
					}
					x, y, innerW := filterBarOrigin(focused)
					second := x + gridColWidths(len(filterFields), innerW)[0] + detailBoxFormGap
					if facet, ok := filterBarHit(focused, tea.MouseMsg{X: second, Y: y}); !ok || facet != "status" {
						t.Errorf("height %d: click on the second field = %q, %v", h, facet, ok)
					}
					if _, ok := filterBarHit(focused, tea.MouseMsg{X: second, Y: y + 1}); ok {
						t.Errorf("height %d: the line under the bar still hits it", h)
					}
				}
			})
		}
	}
}
