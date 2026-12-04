package tui

// box_roles_test.go — VIS-2: recurring text roles are named theme styles; a
// change of the style changes every box that shows the role.

import (
	"strings"
	"testing"

	keybind "github.com/charmbracelet/bubbles/key"

	"github.com/charmbracelet/lipgloss"
	"github.com/charmbracelet/x/ansi"
	"github.com/muesli/termenv"
	"github.com/rierek/lif/internal/tui/theme"
)

func restyle(t *testing.T, s *lipgloss.Style) {
	t.Helper()
	lipgloss.SetColorProfile(termenv.TrueColor)
	t.Cleanup(func() { lipgloss.SetColorProfile(termenv.Ascii) })
	saved := *s
	t.Cleanup(func() { *s = saved })
	*s = lipgloss.NewStyle().Foreground(lipgloss.Color("#123456")).Bold(true)
}

func TestBoxLabelsFollowTheBindingDescRole(t *testing.T) {
	frame := lipgloss.NewStyle()
	renders := map[string]func() string{
		"boxTopBorder":       func() string { return boxTopBorder("Label", 30, frame) },
		"boxTopBorderHotkey": func() string { return boxTopBorderHotkey("Label", "e", 30, frame) },
		"boxTopBorderBadges": func() string { return boxTopBorderBadges("Label", "●○", "e", 30, frame) },
	}
	for name, render := range renders {
		t.Run(name, func(t *testing.T) {
			lipgloss.SetColorProfile(termenv.TrueColor)
			before := render()
			restyle(t, &theme.BindingDesc)
			if render() == before {
				t.Errorf("%s ignores theme.BindingDesc", name)
			}
		})
	}
}

func TestPageDotsAndDefinedMarkFollowNamedStyles(t *testing.T) {
	lipgloss.SetColorProfile(termenv.TrueColor)
	t.Cleanup(func() { lipgloss.SetColorProfile(termenv.Ascii) })
	before := boxFormPageBadge(1, 3, 10)
	restyle(t, &theme.PageDotOn)
	restyle(t, &theme.PageDotOff)
	if boxFormPageBadge(1, 3, 10) == before {
		t.Error("page dots ignore theme.PageDotOn/PageDotOff")
	}
	mark := tagManagementMarkerStyle().Render(tagManagementMarkerGlyph)
	restyle(t, &theme.Defined)
	if tagManagementMarkerStyle().Render(tagManagementMarkerGlyph) == mark {
		t.Error("the defined marker ignores theme.Defined")
	}
}

// TestModalHintWrapsBeforeTheFrameKeepingEntriesWhole guards VIS-26: the hint
// of a modal is wrapped by the code, word by word, before the frame; no key
// and its label are split across lines and nothing runs past the border.
func TestModalHintWrapsBeforeTheFrameKeepingEntriesWhole(t *testing.T) {
	lipgloss.SetColorProfile(termenv.TrueColor)
	t.Cleanup(func() { lipgloss.SetColorProfile(termenv.Ascii) })
	hint := []keybind.Binding{
		labelHint("type", "filter"), labelHint("↑↓", "select entries"), labelHint("enter", "run the entry"),
		labelHint("esc", "close the palette"), labelHint("ctrl+c", "quit at once"),
	}
	for _, w := range []int{24, 30, 40, 60} {
		out := modalPanel("T", "body", hint, w, theme.Mauve)
		lines := strings.Split(ansi.Strip(out), "\n")
		for i, l := range lines {
			if lw := lipgloss.Width(l); lw != w+2 {
				t.Errorf("width %d: line %d is %d cells, want %d:\n%s", w, i, lw, w+2, strings.Join(lines, "\n"))
			}
		}
		plain := stripHint(out)
		for _, entry := range []string{"type filter", "↑↓ select entries", "enter run the entry", "esc close the palette", "ctrl+c quit at once"} {
			if !strings.Contains(plain, entry) {
				t.Errorf("width %d: entry %q was split or lost:\n%s", w, entry, plain)
			}
		}
	}
}
