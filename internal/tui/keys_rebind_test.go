package tui

// keys_rebind_test.go — KEY-1: capture handlers answer to keymap bindings, not
// to key literals or tea.Key* constants. Each test rebinds a key and checks
// that the handler follows it and the old key no longer acts.

import (
	"testing"

	keybind "github.com/charmbracelet/bubbles/key"
	tea "github.com/charmbracelet/bubbletea"
)

func rebindKeys(t *testing.T) *keyMap {
	t.Helper()
	saved := keys
	t.Cleanup(func() { keys = saved })
	return &keys
}

func ctrlX() tea.KeyMsg { return tea.KeyMsg{Type: tea.KeyCtrlX} }

func bind(key string) keybind.Binding {
	return keybind.NewBinding(keybind.WithKeys(key), keybind.WithHelp(key, "x"))
}

func TestPaletteFollowsRebinding(t *testing.T) {
	k := rebindKeys(t)
	k.Back, k.Enter = bind("ctrl+x"), bind("ctrl+y")
	m := fixtureModel(t, fixtureBeans())
	nm, _ := m.openPalette()
	m = nm.(model)

	if nm, _ := m.keyPalette(keyMsg(tea.KeyEsc)); !nm.(model).paletteOpen {
		t.Error("old esc still closes the palette")
	}
	if nm, _ := m.keyPalette(ctrlX()); nm.(model).paletteOpen {
		t.Error("rebound back key does not close the palette")
	}
	m.palQuery = "rdy"
	m.palList.setLen(len(m.palFiltered()))
	if nm, _ := m.keyPalette(keyMsg(tea.KeyEnter)); !nm.(model).paletteOpen {
		t.Error("old enter still runs the palette entry")
	}
	if nm, _ := m.keyPalette(tea.KeyMsg{Type: tea.KeyCtrlY}); nm.(model).view != viewReady {
		t.Error("rebound enter key does not run the palette entry")
	}
}

func TestHelpFollowsRebinding(t *testing.T) {
	k := rebindKeys(t)
	k.Quit, k.Back = bind("Q"), bind("ctrl+x")
	m := fixtureModel(t, fixtureBeans())
	m.helpOpen = true

	if nm, _ := m.keyHelp(runeMsg('q')); !nm.(model).helpOpen {
		t.Error("old q still closes the help")
	}
	if nm, _ := m.keyHelp(runeMsg('Q')); nm.(model).helpOpen {
		t.Error("rebound quit key does not close the help")
	}
	if nm, _ := m.keyHelp(keyMsg(tea.KeyEsc)); !nm.(model).helpOpen {
		t.Error("old esc still closes the help")
	}
	if nm, _ := m.keyHelp(ctrlX()); nm.(model).helpOpen {
		t.Error("rebound back key does not close the help")
	}
}

func TestHelpScrollFollowsRebinding(t *testing.T) {
	k := rebindKeys(t)
	k.PageDown = bind("ctrl+x")
	m := fixtureModel(t, fixtureBeans())
	m.width, m.height = 80, 12
	m.helpOpen = true
	if len(m.helpLines()) <= m.helpHeight() {
		t.Fatal("setup: help must be taller than the window")
	}
	if nm, _ := m.keyHelp(keyMsg(tea.KeyPgDown)); nm.(model).helpScroll != 0 {
		t.Error("old pgdn still scrolls the help")
	}
	if nm, _ := m.keyHelp(ctrlX()); nm.(model).helpScroll == 0 {
		t.Error("rebound page key does not scroll the help")
	}
}

func TestSearchInputFollowsRebinding(t *testing.T) {
	k := rebindKeys(t)
	k.Back, k.Enter = bind("ctrl+x"), bind("ctrl+y")
	m := fixtureModel(t, fixtureBeans())
	m.searchActive = true
	m.searchInput.Focus()

	if nm, _ := m.keySearchInput(keyMsg(tea.KeyEsc)); !nm.(model).searchActive {
		t.Error("old esc still closes the search input")
	}
	if nm, _ := m.keySearchInput(ctrlX()); nm.(model).searchActive {
		t.Error("rebound back key does not close the search input")
	}
	if nm, _ := m.keySearchInput(keyMsg(tea.KeyEnter)); !nm.(model).searchActive {
		t.Error("old enter still commits the search")
	}
	if nm, _ := m.keySearchInput(tea.KeyMsg{Type: tea.KeyCtrlY}); nm.(model).searchActive {
		t.Error("rebound enter key does not commit the search")
	}
}

func TestFormEscFollowsRebinding(t *testing.T) {
	k := rebindKeys(t)
	k.Back = bind("ctrl+x")
	m := fixtureModel(t, fixtureBeans())
	nm, _ := m.openCreateForm()
	m = nm.(model)
	if nm, _ := m.keyForm(keyMsg(tea.KeyEsc)); nm.(model).form == nil {
		t.Error("old esc still aborts the form")
	}
	if nm, _ := m.keyForm(ctrlX()); nm.(model).form != nil {
		t.Error("rebound back key does not abort the form")
	}
}

func TestPickerFacetKeysFollowRebinding(t *testing.T) {
	k := rebindKeys(t)
	k.PickerFacetType = bind("ctrl+x")
	m := fixtureModel(t, fixtureBeans())
	f := newPickerFilter()
	if _, _, changed := m.keyPickerFilter(f, tea.KeyMsg{Type: tea.KeyCtrlT}); changed {
		t.Error("old ctrl+t still cycles the type chip")
	}
	if got, _, changed := m.keyPickerFilter(f, ctrlX()); !changed || got.facetType == f.facetType {
		t.Error("rebound facet key does not cycle the type chip")
	}
}
