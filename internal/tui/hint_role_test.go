package tui

import (
	"strings"
	"testing"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"
	"github.com/muesli/termenv"

	"github.com/rierek/lif/internal/tui/theme"
	"github.com/rierek/lif/pkg/item"
)

// TestSecondaryTextUsesTheHintRole: help descriptions, the lobby's column head
// and an empty body are hint text, which keeps 4.5:1 in every flavour.
func TestSecondaryTextUsesTheHintRole(t *testing.T) {
	lipgloss.SetColorProfile(termenv.TrueColor)
	defer lipgloss.SetColorProfile(termenv.Ascii)

	m := step(t, fitModel(t), tea.WindowSizeMsg{Width: 120, Height: 60})
	m.helpOpen = true
	lobby := m
	lobby.helpOpen, lobby.view = false, viewLobby
	for name, c := range map[string]struct{ out, text string }{
		"help":  {m.View(), "press " + hk(keys.Search) + " to search"},
		"lobby": {lobby.View(), "open/total"},
		"body":  {bodySectionBody(&item.Item{}, 40), "(no body)"},
	} {
		if !strings.Contains(c.out, theme.Muted.Render(c.text)) {
			t.Errorf("%s: %q is not drawn as hint text", name, c.text)
		}
	}
}
