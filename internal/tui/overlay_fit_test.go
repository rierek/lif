package tui

// overlay_fit_test.go — GEN-1/GEN-3/QA-12 at the smallest supported terminal:
// every overlay, modal and form opened at 80x24 fits the screen and keeps its
// bottom border and exit hint visible.

import (
	"fmt"
	"strings"
	"testing"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"
	"github.com/charmbracelet/x/ansi"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/testhome"
)

const fitW, fitH = 80, 24

// manyBeans is a repo big enough to overflow every list: 40 tagged items
// under one epic.
func manyBeans() []*item.Item {
	out := []*item.Item{
		{ID: "ms-1", Title: "Milestone", Status: "todo", Type: "milestone", Priority: "normal"},
		{ID: "ep-1", Title: "Epic", Status: "todo", Type: "epic", Priority: "normal", Parent: "ms-1"},
	}
	for i := 0; i < 40; i++ {
		out = append(out, &item.Item{
			ID: fmt.Sprintf("tk-%02d", i), Title: fmt.Sprintf("Task number %02d with a longish title", i),
			Status: "todo", Type: "task", Priority: "normal", Parent: "ep-1",
			Tags: []string{fmt.Sprintf("tag%02d", i)},
		})
	}
	return out
}

func fitModel(t *testing.T) model {
	t.Helper()
	testhome.Set(t, t.TempDir())
	m := fixtureModel(t, manyBeans())
	m = step(t, m, tea.WindowSizeMsg{Width: fitW, Height: fitH})
	return focusBeanFull(m, "tk-03")
}

type fitCase struct {
	name string
	open func(t *testing.T, m model) model
	box  func(m model) string
}

func fitCases() []fitCase {
	press := func(r rune) func(*testing.T, model) model {
		return func(t *testing.T, m model) model { return step(t, m, runeMsg(r)) }
	}
	return []fitCase{
		{"palette", func(t *testing.T, m model) model { nm, _ := m.openPalette(); return nm.(model) }, model.paletteBox},
		{"help", func(t *testing.T, m model) model { m.helpOpen = true; return m }, model.helpBox},
		{"filter menu", func(t *testing.T, m model) model { return m.openFilterMenu() }, model.filterMenuBox},
		{"value menu", press('s'), model.valueMenuBox},
		{"tag picker", press('g'), model.tagPickerBox},
		{"parent picker", press('a'), model.parentPickerBox},
		{"blocking picker", press('b'), model.blockingPickerBox},
		{"delete confirm", press('d'), model.deleteBox},
		{"create form", press('c'), model.formChrome},
		{"settings form", func(t *testing.T, m model) model { nm, _ := m.openSettingsForm(); return nm.(model) }, model.formChrome},
		{"quit confirm", func(t *testing.T, m model) model { m.confirmQuit = true; return m }, model.quitBox},
		{"create confirm", func(t *testing.T, m model) model {
			m.overlay, m.createLabel = overlayCreateConfirm, "Item (task): a title"
			return m
		}, model.createConfirmBox},
		{"task output", func(t *testing.T, m model) model {
			m.overlay, m.taskOutputTitle = overlayTaskOutput, "build — exit 1"
			for i := 0; i < 60; i++ {
				m.taskOutputLines = append(m.taskOutputLines, fmt.Sprintf("output line %d %s", i, strings.Repeat("x", 120)))
			}
			return m
		}, model.taskOutputBox},
		{"waves level picker", func(t *testing.T, m model) model {
			m = focusBeanFull(m, "ms-1")
			m = step(t, m, runeMsg('W'))
			return step(t, m, keyMsg(tea.KeyTab))
		}, model.wavesPickerBox},
	}
}

func TestEveryOverlayFitsAt80x24(t *testing.T) {
	for _, c := range fitCases() {
		t.Run(c.name, func(t *testing.T) {
			m := c.open(t, fitModel(t))
			box := c.box(m)
			if h := lipgloss.Height(box); h > fitH {
				t.Errorf("box is %d lines, want <= %d:\n%s", h, fitH, ansi.Strip(box))
			}
			if w := lipgloss.Width(box); w > fitW {
				t.Errorf("box is %d cells wide, want <= %d", w, fitW)
			}
			plain := strings.Split(ansi.Strip(box), "\n")
			if bottom := plain[len(plain)-1]; !strings.HasPrefix(bottom, "╰") {
				t.Errorf("bottom border missing, last line %q", bottom)
			}
			view := m.View()
			lines := strings.Split(view, "\n")
			if len(lines) != fitH {
				t.Errorf("View() is %d lines, want %d", len(lines), fitH)
			}
			for i, l := range lines {
				if w := lipgloss.Width(l); w > fitW {
					t.Errorf("View() line %d is %d cells, want <= %d", i, w, fitW)
				}
			}
		})
	}
}

// TestEveryModeNamesItsExit guards GEN-3 at 80x24: the box (or the footer
// under it) names a key that leaves the mode.
func TestEveryModeNamesItsExit(t *testing.T) {
	for _, c := range fitCases() {
		t.Run(c.name, func(t *testing.T) {
			m := c.open(t, fitModel(t))
			text := stripHint(c.box(m)) + "\n" + stripHint(m.View())
			if !strings.Contains(text, "esc") {
				t.Errorf("no exit key named:\n%s", text)
			}
		})
	}
}

// TestPaletteKeepsCursorVisibleWhileScrolling guards GEN-1 for the palette: the
// cursor row stays in the box from the first to the last command, with an item
// focused (22+ commands).
func TestPaletteKeepsCursorVisibleWhileScrolling(t *testing.T) {
	nm, _ := fitModel(t).openPalette()
	m := nm.(model)
	n := len(m.palFiltered())
	if n < 20 {
		t.Fatalf("setup: only %d commands with a focused item", n)
	}
	for i := 0; i < n; i++ {
		box := ansi.Strip(m.paletteBox())
		want := "▸ " + m.palFiltered()[i].label
		if !strings.Contains(box, want) {
			t.Fatalf("cursor %d: %q not visible:\n%s", i, want, box)
		}
		if lipgloss.Height(box) > fitH {
			t.Fatalf("cursor %d: box is %d lines", i, lipgloss.Height(box))
		}
		m = step(t, m, keyMsg(tea.KeyDown))
	}
}

// TestPaletteFitsWhereItsHintWrapsLonger guards the row budget: on a narrow
// terminal the hint wraps to more lines, and the window shrinks by exactly
// that much, so the box still fits and shows its bottom border.
func TestPaletteFitsWhereItsHintWrapsLonger(t *testing.T) {
	for _, w := range []int{80, 48, 40, 34, 26} {
		m := fitModel(t)
		m = step(t, m, tea.WindowSizeMsg{Width: w, Height: fitH})
		m = step(t, m, tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'K'}})
		for range 30 {
			m = step(t, m, keyMsg(tea.KeyDown))
		}
		box := m.paletteBox()
		if h := lipgloss.Height(box); h > fitH {
			t.Errorf("width %d: palette is %d lines, want <= %d:\n%s", w, h, fitH, ansi.Strip(box))
		}
		plain := strings.Split(ansi.Strip(box), "\n")
		if !strings.HasPrefix(plain[len(plain)-1], "╰") {
			t.Errorf("width %d: bottom border missing", w)
		}
	}
}

// TestModalsAndToastFitNarrowTerminals guards GEN-1 below the width floors:
// the terminal cap wins, so neither a box nor the frame that places it is
// wider than the screen.
func TestModalsAndToastFitNarrowTerminals(t *testing.T) {
	for _, w := range []int{20, 27, 35, 40, 50, 53} {
		for _, c := range fitCases() {
			t.Run(fmt.Sprintf("%s/%d", c.name, w), func(t *testing.T) {
				m := c.open(t, fitModel(t))
				m = step(t, m, tea.WindowSizeMsg{Width: w, Height: fitH})
				box := c.box(m)
				if got := lipgloss.Width(box); got > w {
					t.Errorf("box is %d cells wide, want <= %d:\n%s", got, w, ansi.Strip(box))
				}
				// Below 27 columns the frame itself does not fit.
				if got := lipgloss.Width(m.View()); w >= 27 && got > w {
					t.Errorf("View() is %d cells wide, want <= %d:\n%s", got, w, ansi.Strip(m.View()))
				}
			})
		}
		m := step(t, fitModel(t), tea.WindowSizeMsg{Width: w, Height: fitH})
		m, _ = m.showToast(toastError, "could not write the item file", "permission denied: .beans/tk-03--a-long-file-name.md", true)
		if got := lipgloss.Width(m.toastBox()); got > w {
			t.Errorf("toast at %d is %d cells wide", w, got)
		}
	}
}
