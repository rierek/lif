package tui

import (
	"strings"
	"testing"

	"github.com/charmbracelet/lipgloss"
	"github.com/muesli/termenv"

	"github.com/rierek/lif/internal/tui/theme"
	"github.com/rierek/lif/internal/ui"
)

// TestGlowRenderEmptyBodyReturnsEmpty guards glowRender's empty-input
// short-circuit (port devd editor.go:102-126).
func TestGlowRenderEmptyBodyReturnsEmpty(t *testing.T) {
	if got := glowRender("", 80); got != "" {
		t.Errorf("glowRender(\"\", 80) = %q, want empty string", got)
	}
}

// TestGlowRenderAsciiProfileProducesNoEscapeSequences guards Golden-
// Determinism for future Detail goldens: under the Ascii color profile,
// glowRender's glamour output must never contain a raw ESC[ sequence (notty
// style).
func TestGlowRenderAsciiProfileProducesNoEscapeSequences(t *testing.T) {
	lipgloss.SetColorProfile(termenv.Ascii)

	out := glowRender("# Heading\n\nSome **bold** body text.", 80)
	if strings.Contains(out, "\x1b[") {
		t.Errorf("glowRender under Ascii profile must contain no escape sequences, got: %q", out)
	}
	if !strings.Contains(out, "Heading") {
		t.Errorf("glowRender output missing rendered content: %q", out)
	}
}

// TestGlowRenderFollowsFlavour: latte renders with the light style, and the
// next flavour change takes effect at once.
func TestGlowRenderFollowsFlavour(t *testing.T) {
	lipgloss.SetColorProfile(termenv.TrueColor)
	t.Cleanup(func() {
		lipgloss.SetColorProfile(termenv.Ascii)
		theme.Apply(ui.DefaultTheme())
	})
	latte, ok := ui.ThemeByName("latte")
	if !ok {
		t.Fatal("latte theme missing")
	}

	// 252 and 234 are the body text colours of glamour's dark and light style.
	for _, c := range []struct {
		flavour ui.Theme
		text    string
	}{{ui.DefaultTheme(), "38;5;252m"}, {latte, "38;5;234m"}, {ui.DefaultTheme(), "38;5;252m"}} {
		theme.Apply(c.flavour)
		if out := glowRender("Some body text.", 80); !strings.Contains(out, c.text) {
			t.Errorf("%s: body text colour %s missing: %q", c.flavour.Name, c.text, out)
		}
	}
}
