package tui

// keys_rebind_test.go — KEY-1: capture handlers answer to keymap bindings, not
// to key literals or tea.Key* constants. Each test rebinds a key and checks
// that the handler follows it and the old key no longer acts.

import (
	"regexp"
	"strings"
	"testing"

	keybind "github.com/charmbracelet/bubbles/key"
	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/x/ansi"

	"github.com/rierek/lif/internal/tui/waves"
)

func rebindKeys(t *testing.T) *keyMap {
	t.Helper()
	saved := keys
	t.Cleanup(func() { keys = saved })
	return &keys
}

func ctrlX() tea.KeyMsg { return tea.KeyMsg{Type: tea.KeyCtrlX} }

func ctrlKey(t tea.KeyType) tea.KeyMsg { return tea.KeyMsg{Type: t} }

func bind(key string) keybind.Binding {
	return keybind.NewBinding(keybind.WithKeys(key), keybind.WithHelp(key, "x"))
}

// rebindCase rebinds one keyMap binding to ctrl+x and checks the handler under
// test: the old key must no longer act, ctrl+x must. setup builds the model
// (and any state that makes the key observable), act sends one key to the
// handler, took reports whether the key had its effect.
type rebindCase struct {
	name   string
	rebind func(k *keyMap, b keybind.Binding)
	old    tea.KeyMsg
	setup  func(t *testing.T) model
	act    func(m model, msg tea.KeyMsg) model
	took   func(before, after model) bool
}

func runRebindCases(t *testing.T, cases []rebindCase) {
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			k := rebindKeys(t)
			c.rebind(k, bind("ctrl+x"))
			m := c.setup(t)
			if c.took(m, c.act(m, c.old)) {
				t.Errorf("old key %q still acts after the rebinding", c.old.String())
			}
			if !c.took(m, c.act(m, ctrlX())) {
				t.Error("rebound key does not act")
			}
		})
	}
}

func paletteModel(t *testing.T) model {
	nm, _ := fixtureModel(t, fixtureBeans()).openPalette()
	return nm.(model)
}

func paletteAct(m model, msg tea.KeyMsg) model { nm, _ := m.keyPalette(msg); return nm.(model) }

func TestPaletteFollowsRebinding(t *testing.T) {
	withQuery := func(q string, cursor int) func(*testing.T) model {
		return func(t *testing.T) model {
			m := paletteModel(t)
			m.palQuery = q
			m.palList.setLen(len(m.palFiltered()))
			m.palList.cursor = cursor
			return m
		}
	}
	cursor := func(a, b model) bool { return a.palList.cursor != b.palList.cursor }
	runRebindCases(t, []rebindCase{
		{"back", func(k *keyMap, b keybind.Binding) { k.Back = b }, keyMsg(tea.KeyEsc), withQuery("", 0), paletteAct,
			func(_, a model) bool { return !a.paletteOpen }},
		{"quit now", func(k *keyMap, b keybind.Binding) { k.QuitNow = b }, ctrlKey(tea.KeyCtrlC), withQuery("", 0), paletteAct,
			func(_, a model) bool { return !a.paletteOpen }},
		{"enter", func(k *keyMap, b keybind.Binding) { k.Enter = b }, keyMsg(tea.KeyEnter), withQuery("rdy", 0), paletteAct,
			func(_, a model) bool { return a.view == viewReady }},
		{"backspace", func(k *keyMap, b keybind.Binding) { k.Backspace = b }, keyMsg(tea.KeyBackspace), withQuery("ab", 0), paletteAct,
			func(_, a model) bool { return a.palQuery == "a" }},
		{"arrow up", func(k *keyMap, b keybind.Binding) { k.ArrowUp = b }, keyMsg(tea.KeyUp), withQuery("", 1), paletteAct, cursor},
		{"arrow down", func(k *keyMap, b keybind.Binding) { k.ArrowDown = b }, keyMsg(tea.KeyDown), withQuery("", 0), paletteAct, cursor},
	})
}

func TestHelpFollowsRebinding(t *testing.T) {
	help := func(searching bool, query string, scroll int) func(*testing.T) model {
		return func(t *testing.T) model {
			m := fixtureModel(t, fixtureBeans())
			m.width, m.height = 80, 12
			m.helpOpen, m.helpSearching, m.helpQuery, m.helpScroll = true, searching, query, scroll
			if len(m.helpLines()) <= m.helpHeight()+scroll {
				t.Fatal("setup: help must be taller than the window")
			}
			return m
		}
	}
	act := func(m model, msg tea.KeyMsg) model { nm, _ := m.keyHelp(msg); return nm.(model) }
	scrolled := func(b, a model) bool { return a.helpScroll != b.helpScroll }
	runRebindCases(t, []rebindCase{
		{"back", func(k *keyMap, b keybind.Binding) { k.Back = b }, keyMsg(tea.KeyEsc), help(false, "", 0), act,
			func(_, a model) bool { return !a.helpOpen }},
		{"quit", func(k *keyMap, b keybind.Binding) { k.Quit = b }, runeMsg('q'), help(false, "", 0), act,
			func(_, a model) bool { return !a.helpOpen }},
		{"help", func(k *keyMap, b keybind.Binding) { k.Help = b }, runeMsg('?'), help(false, "", 0), act,
			func(_, a model) bool { return !a.helpOpen }},
		{"search", func(k *keyMap, b keybind.Binding) { k.Search = b }, runeMsg('/'), help(false, "", 0), act,
			func(_, a model) bool { return a.helpSearching }},
		{"enter in search", func(k *keyMap, b keybind.Binding) { k.Enter = b }, keyMsg(tea.KeyEnter), help(true, "ab", 0), act,
			func(_, a model) bool { return !a.helpSearching }},
		{"backspace in search", func(k *keyMap, b keybind.Binding) { k.Backspace = b }, keyMsg(tea.KeyBackspace), help(true, "ab", 0), act,
			func(_, a model) bool { return a.helpQuery == "a" }},
		{"arrow up", func(k *keyMap, b keybind.Binding) { k.ArrowUp = b }, keyMsg(tea.KeyUp), help(true, "", 3), act, scrolled},
		{"arrow down", func(k *keyMap, b keybind.Binding) { k.ArrowDown = b }, keyMsg(tea.KeyDown), help(true, "", 0), act, scrolled},
		{"page up", func(k *keyMap, b keybind.Binding) { k.PageUp = b }, keyMsg(tea.KeyPgUp), help(false, "", 5), act, scrolled},
		{"page down", func(k *keyMap, b keybind.Binding) { k.PageDown = b }, keyMsg(tea.KeyPgDown), help(false, "", 0), act, scrolled},
	})
}

func TestSearchInputFollowsRebinding(t *testing.T) {
	setup := func(t *testing.T) model {
		m := fixtureModel(t, fixtureBeans())
		m.searchActive = true
		m.searchInput.Focus()
		return m
	}
	act := func(m model, msg tea.KeyMsg) model { nm, _ := m.keySearchInput(msg); return nm.(model) }
	closed := func(_, a model) bool { return !a.searchActive }
	runRebindCases(t, []rebindCase{
		{"back", func(k *keyMap, b keybind.Binding) { k.Back = b }, keyMsg(tea.KeyEsc), setup, act, closed},
		{"enter", func(k *keyMap, b keybind.Binding) { k.Enter = b }, keyMsg(tea.KeyEnter), setup, act, closed},
	})
}

func TestFormEscFollowsRebinding(t *testing.T) {
	setup := func(t *testing.T) model {
		nm, _ := fixtureModel(t, fixtureBeans()).openCreateForm()
		return nm.(model)
	}
	act := func(m model, msg tea.KeyMsg) model { nm, _ := m.keyForm(msg); return nm.(model) }
	runRebindCases(t, []rebindCase{
		{"back", func(k *keyMap, b keybind.Binding) { k.Back = b }, keyMsg(tea.KeyEsc), setup, act,
			func(_, a model) bool { return a.form == nil }},
	})
}

func TestPickerFacetKeysFollowRebinding(t *testing.T) {
	setup := func(t *testing.T) model { return fixtureModel(t, fixtureBeans()) }
	act := func(m model, msg tea.KeyMsg) model {
		f, _, changed := m.keyPickerFilter(newPickerFilter(), msg)
		if changed {
			m.blockFilter = f // carries the cycled chip out of the handler
		}
		return m
	}
	took := func(field func(pickerFilter) string) func(_, a model) bool {
		return func(_, a model) bool { return field(a.blockFilter) != "" }
	}
	type fieldOf = func(pickerFilter) string
	runRebindCases(t, []rebindCase{
		{"type", func(k *keyMap, b keybind.Binding) { k.PickerFacetType = b }, ctrlKey(tea.KeyCtrlT), setup, act,
			took(fieldOf(func(f pickerFilter) string { return f.facetType }))},
		{"status", func(k *keyMap, b keybind.Binding) { k.PickerFacetStatus = b }, ctrlKey(tea.KeyCtrlN), setup, act,
			took(fieldOf(func(f pickerFilter) string { return f.facetStatus }))},
		{"priority", func(k *keyMap, b keybind.Binding) { k.PickerFacetPriority = b }, ctrlKey(tea.KeyCtrlP), setup, act,
			took(fieldOf(func(f pickerFilter) string { return f.facetPriority }))},
		{"tag", func(k *keyMap, b keybind.Binding) { k.PickerFacetTag = b }, ctrlKey(tea.KeyCtrlG),
			func(t *testing.T) model { return fixtureModel(t, fixtureBeansTagged()) }, act,
			took(fieldOf(func(f pickerFilter) string { return f.facetTag }))},
	})
}

func TestArrowKeysFollowRebindingInListsWithTextFields(t *testing.T) {
	tagPicker := func(cursor int) func(*testing.T) model {
		return func(t *testing.T) model {
			m := step(t, focusBean(fixtureModel(t, fixtureBeansTagged()), "tk-1"), runeMsg('g'))
			m.tagInputSuggestCursor = cursor
			return m
		}
	}
	tagAct := func(m model, msg tea.KeyMsg) model { nm, _ := m.keyTagPicker(msg); return nm.(model) }
	tagMoved := func(b, a model) bool { return a.tagInputSuggestCursor != b.tagInputSuggestCursor }

	lobby := func(cursor int) func(*testing.T) model {
		return func(t *testing.T) model {
			m := lobbyFixtureModelWithClient(t, []string{"/tmp/repo-a", "/tmp/repo-b", "/tmp/repo-c"})
			m.repoFilterOpen = true // keys.Up/Down are text there; only the arrows move
			m.repoList.cursor = cursor
			return m
		}
	}
	lobbyAct := func(m model, msg tea.KeyMsg) model { nm, _ := m.keyLobby(msg); return nm.(model) }
	lobbyMoved := func(b, a model) bool { return a.repoList.cursor != b.repoList.cursor }

	picker := func(key rune, cursor int) func(*testing.T) model {
		return func(t *testing.T) model {
			m := step(t, focusBeanFull(fixtureModel(t, filterBeansFixture()), "tk-1"), runeMsg(key))
			m.menu.cursor = cursor
			return m
		}
	}
	blockAct := func(m model, msg tea.KeyMsg) model { nm, _ := m.keyBlockingPicker(msg); return nm.(model) }
	parentAct := func(m model, msg tea.KeyMsg) model { nm, _ := m.keyParentPicker(msg); return nm.(model) }
	menuMoved := func(b, a model) bool { return a.menu.cursor != b.menu.cursor }

	up := func(k *keyMap, b keybind.Binding) { k.ArrowUp = b }
	down := func(k *keyMap, b keybind.Binding) { k.ArrowDown = b }
	runRebindCases(t, []rebindCase{
		{"tag picker up", up, keyMsg(tea.KeyUp), tagPicker(1), tagAct, tagMoved},
		{"tag picker down", down, keyMsg(tea.KeyDown), tagPicker(0), tagAct, tagMoved},
		{"lobby filter up", up, keyMsg(tea.KeyUp), lobby(1), lobbyAct, lobbyMoved},
		{"lobby filter down", down, keyMsg(tea.KeyDown), lobby(0), lobbyAct, lobbyMoved},
		{"blocking picker up", up, keyMsg(tea.KeyUp), picker('b', 1), blockAct, menuMoved},
		{"blocking picker down", down, keyMsg(tea.KeyDown), picker('b', 0), blockAct, menuMoved},
		{"parent picker up", up, keyMsg(tea.KeyUp), picker('a', 1), parentAct, menuMoved},
		{"parent picker down", down, keyMsg(tea.KeyDown), picker('a', 0), parentAct, menuMoved},
	})
}

// hintRebinds gives every binding that shows up in a modal hint a key no
// default uses; its Help key is that same text, so a hint that still prints
// the old key name was not rendered from the binding.
func hintRebinds(k *keyMap) {
	k.Back, k.Enter, k.Confirm, k.Cancel = bind("ctrl+x"), bind("ctrl+y"), bind("ctrl+w"), bind("ctrl+v")
	k.Search, k.Toggle, k.FilterClear, k.Help = bind("ctrl+s"), bind("ctrl+a"), bind("ctrl+b"), bind("ctrl+h")
	k.Quit, k.ArrowUp, k.ArrowDown = bind("ctrl+q"), bind("ctrl+u"), bind("ctrl+j")
	k.PageUp, k.PageDown, k.TagToggle, k.BlockingToggle = bind("ctrl+o"), bind("ctrl+l"), bind("ctrl+d"), bind("ctrl+f")
	k.Refresh = bind("ctrl+g")
	k.Up, k.Down, k.Left, k.Right, k.Filter = bind("ctrl+1"), bind("ctrl+2"), bind("ctrl+3"), bind("ctrl+4"), bind("ctrl+5")
}

var oldKeyWords = regexp.MustCompile(`\b(esc|enter|space|pgup|pgdn|pgdown)\b|[↑↓←→]`)

// TestModalHintsAreRenderedFromBindings guards KEY-1: after rebinding the keys
// a modal advertises, no modal still names an old key and each names the new
// one.
func TestModalHintsAreRenderedFromBindings(t *testing.T) {
	type modalCase struct {
		name string
		open func(t *testing.T, m model) model
		box  func(m model) string
		want string // one rebound key the modal must name
	}
	cases := []modalCase{}
	wants := map[string]string{
		"palette": "ctrl+x", "help": "ctrl+x", "filter menu": "ctrl+x", "value menu": "ctrl+x", "tag picker": "ctrl+x",
		"parent picker": "ctrl+x", "blocking picker": "ctrl+x", "delete confirm": "ctrl+w", "create form": "ctrl+x",
		"settings form": "ctrl+x", "quit confirm": "ctrl+w", "create confirm": "ctrl+w", "task output": "ctrl+x",
		"waves level picker": "ctrl+x",
	}
	for _, c := range fitCases() {
		cases = append(cases, modalCase{c.name, c.open, c.box, wants[c.name]})
	}
	cases = append(cases, modalCase{"tag management delete", func(t *testing.T, m model) model {
		m.tagMgmtDeleteConfirm, m.tagMgmtDeleteTarget = true, "ui"
		return m
	}, model.tagMgmtDeleteConfirmBox, "ctrl+w"})
	cases = append(cases, modalCase{"tag management input", func(t *testing.T, m model) model {
		m.tagMgmtInputMode = "create"
		return m
	}, func(m model) string { return strings.Join(m.tagMgmtInputRows(), "\n") }, "ctrl+x"})

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			k := rebindKeys(t)
			hintRebinds(k)
			m := c.open(t, fitModel(t))
			got := stripHint(c.box(m))
			if loc := oldKeyWords.FindString(got); loc != "" {
				t.Errorf("hint still names the old key %q:\n%s", loc, got)
			}
			if !strings.Contains(got, c.want) {
				t.Errorf("hint does not name the rebound key %q:\n%s", c.want, got)
			}
			if c.name == "help" && !strings.Contains(got, "ctrl+s search") {
				t.Errorf("help hint does not name the Search binding:\n%s", got)
			}
		})
	}
}

// TestInlineKeyNamesFollowTheKeymap: sentences that name a key read it from
// the binding too.
func TestInlineKeyNamesFollowTheKeymap(t *testing.T) {
	k := rebindKeys(t)
	k.Search, k.Refresh = bind("ctrl+s"), bind("ctrl+g")
	lobby := stripHint(lobbyFixtureModelWithClient(t, []string{"/tmp/a"}).viewLobby())
	if !strings.Contains(lobby, "press ctrl+s to filter") {
		t.Errorf("lobby filter hint does not follow the Search binding:\n%s", lobby)
	}
	m := fixtureModel(t, fixtureBeans())
	m.watchUnavailable = true
	if got := m.statusLine(80); !strings.Contains(ansi.Strip(got), "ctrl+g for manual reload") {
		t.Errorf("status line = %q, want the Refresh binding named", got)
	}
}

// TestYankHintFollowsTheKeymap: the toast that offers the yank variants names
// the second keys from the bindings.
func TestYankHintFollowsTheKeymap(t *testing.T) {
	k := rebindKeys(t)
	k.YankItem = keybind.NewBinding(keybind.WithKeys("yI"), keybind.WithHelp("yI", "copy"))
	if got := yankHintTitle(); !strings.Contains(got, "I ID+title") || strings.Contains(got, "i ID+title") {
		t.Errorf("yank hint = %q, want the rebound second key", got)
	}
}

// TestFooterHintsAreRenderedFromBindings is KEY-1 for the footers and the
// archive placeholder: after rebinding the arrows and the filter key, no
// arrow glyph or old key name is left, and the new keys stand in the text.
func TestFooterHintsAreRenderedFromBindings(t *testing.T) {
	k := rebindKeys(t)
	hintRebinds(k)
	plain := func(bs []keybind.Binding) string { return stripHint(renderBindings(bs)) }
	waves := openWavesOn(t, wavesModel(t), "ms-w")
	_, wavesFoot := waves.wavesChrome(120)
	lobby := lobbyFixtureModelWithClient(t, []string{"/tmp/a"})
	lobbyFilter := lobby
	lobbyFilter.repoFilterOpen = true
	cases := []struct{ name, got, want string }{
		{"filter field footer", plain(filterFieldLocalBindings()), "ctrl+3/ctrl+4 field"},
		{"palette footer", plain(paletteLocalBindings()), "ctrl+u/ctrl+j select"},
		{"lobby footer", plain(lobby.lobbyLocalBindings()), "ctrl+1/ctrl+2 move"},
		{"lobby filter footer", plain(lobbyFilter.lobbyLocalBindings()), "ctrl+1/ctrl+2 move"},
		{"waves footer", stripHint(wavesFoot), "ctrl+1/ctrl+2/ctrl+3/ctrl+4 move"},
		{"archive placeholder", stripHint(treeRowText(treeNode{placeholder: true, hiddenCount: 3}, "")), "ctrl+5→Archive"},
	}
	for _, c := range cases {
		if loc := oldKeyWords.FindString(c.got); loc != "" && c.name != "archive placeholder" {
			t.Errorf("%s still names the old key %q: %q", c.name, loc, c.got)
		}
		if !strings.Contains(c.got, c.want) {
			t.Errorf("%s = %q, want it to contain %q", c.name, c.got, c.want)
		}
	}
}

// TestScrollHintNamesOnlyKeysTheHandlerMatches: the help and task-output
// scroll hints list the keys their handlers act on. j and l page the detail
// body only at detail focus (keys.PageUp/PageDown carry them as help
// aliases) and must not be advertised in a modal that ignores them.
func TestScrollHintNamesOnlyKeysTheHandlerMatches(t *testing.T) {
	help := fitModel(t)
	help.helpOpen = true
	for name, got := range map[string]string{
		"help":        stripHint(help.helpBox()),
		"task output": stripHint(renderBindings(taskOutputLocalBindings())),
	} {
		for _, alias := range []string{"pgup/j", "pgdn/l"} {
			if strings.Contains(got, alias) {
				t.Errorf("%s hint advertises %q, which its handler ignores:\n%s", name, alias, got)
			}
		}
		if !strings.Contains(got, "pgup/pgdn") {
			t.Errorf("%s hint lacks the page keys:\n%s", name, got)
		}
	}
}

// TestPickerFacetBadgesFollowRebinding: the hotkey badges on the picker's
// filter chips read the PickerFacet bindings, in the parent and the blocking
// picker alike.
func TestPickerFacetBadgesFollowRebinding(t *testing.T) {
	badge := func(key, help string) keybind.Binding {
		return keybind.NewBinding(keybind.WithKeys(key), keybind.WithHelp(help, "x"))
	}
	for _, c := range []struct {
		name string
		open rune
		box  func(model) string
	}{{"parent picker", 'a', model.parentPickerBox}, {"blocking picker", 'b', model.blockingPickerBox}} {
		t.Run(c.name, func(t *testing.T) {
			k := rebindKeys(t)
			k.PickerFacetType, k.PickerFacetStatus = badge("ctrl+1", "^1"), badge("ctrl+2", "^2")
			k.PickerFacetPriority, k.PickerFacetTag = badge("ctrl+3", "^3"), badge("ctrl+4", "^4")
			m := step(t, focusBean(fixtureModel(t, fixtureBeans()), "tk-1"), runeMsg(c.open))
			got := stripHint(c.box(m))
			for _, want := range []string{"^1", "^2", "^3", "^4"} {
				if !strings.Contains(got, want) {
					t.Errorf("badge %s missing:\n%s", want, got)
				}
			}
			for _, old := range []string{"^t", "^n", "^p", "^g"} {
				if strings.Contains(got, old) {
					t.Errorf("badge %s still shown:\n%s", old, got)
				}
			}
		})
	}
}

// TestTextNamesOnlyKeysThatAct: the help search prompt follows a rebound search
// key, and an empty root without a parent does not offer "up".
func TestTextNamesOnlyKeysThatAct(t *testing.T) {
	rebindKeys(t).Search = bind("ctrl+x")
	help := model{helpOpen: true, helpQuery: "tag", width: 80, height: 24}
	if box := ansi.Strip(help.helpBox()); !strings.Contains(box, "ctrl+x tag") {
		t.Errorf("help search prompt does not show the rebound key:\n%s", box)
	}

	m := openWavesOn(t, wavesModel(t), "top")
	m.waves.board = waves.Build(nil, "")
	if hint := ansi.Strip(strings.Join(m.wavesRows(80, 10), "\n")); strings.Contains(hint, "up one level") {
		t.Errorf("root without parent offers up one level:\n%s", hint)
	}
}
