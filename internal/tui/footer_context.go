package tui

// footer_context.go — the context-sensitive Footer Zone 3 (PF-11
// Q04-Antwort, design-spec.md §15, epic-E7-plan.md Task 7, bean bt-m6at):
// while a Filter-Menu/node-action-Overlay/Search/Command-Center/Help fully
// captures input (handleKey's own capture-order precedent, update.go), the
// view-local bindings underneath (roadmapRepoLocalBindings/
// readyLocalBindings) are non-functional -- showing them in the footer
// would actively mislead. contextualLocalHint swaps the footer to the
// ACTIVE capture state's own bindings instead.
//
// An open huh Form and m.confirmQuit are capture states too: the footer
// shows their keys (formLocalBindings, confirmGateLocalBindings), never the
// view's. The overlays covered below (Filter-Menu/Value-Menu/Tag-/
// Parent-/Blocking-Picker) also already render their OWN inline hint line
// at the top of their body (e.g. filterMenuBox's "space/x:toggle X:clear
// esc:close") -- that is a separate, pre-existing surface; this
// file's job is strictly the OUTER footer (Zone 3, visible around/below the
// centered modal), which epic-E7-plan.md Task 7 Step 6 explicitly wants
// synced to the same active context too (Q04's underlying complaint: the
// outer footer kept showing STALE Tree/Ready hints while a totally
// different overlay had full input capture).
import (
	"strings"

	keybind "github.com/charmbracelet/bubbles/key"
	"github.com/charmbracelet/x/ansi"
)

// filterMenuApplyHint is enter's binding inside the filter value menu: enter
// toggles the cursored value (the filter applies at once) and keeps the menu
// open, so the global keys.Enter label ("open") would be a lie there. A
// deliberately standalone keybind.Binding (NOT a keyMap struct field, see
// keymap_test.go's TestHelpGroupsCoverEveryBindingExactlyOnce); the handler
// (keyFilterMenu, box_filter_facets.go) matches THIS value, so bt-z4w7's
// "the label IS the binding" holds literally.
var filterMenuApplyHint = keybind.NewBinding(keybind.WithKeys("enter"), keybind.WithHelp("enter", "apply"))

// filterFieldMoveHint and filterFieldOpenHint label the focused filter
// field's own keys (keyFilterField, layout.go): left/right pick the field,
// enter opens its value menu. Standalone for the same reason as
// filterMenuApplyHint; keyFilterField matches filterFieldOpenHint itself.
var (
	filterFieldMoveHint = keybind.NewBinding(keybind.WithKeys("left", "right"), keybind.WithHelp("←/→", "field"))
	filterFieldOpenHint = keybind.NewBinding(keybind.WithKeys("enter"), keybind.WithHelp("enter", "values"))
)

// --- bean bt-z4w7 (B7): footer labels DERIVED from the active binding ---
//
// The bug this section closes is a CLASS, not two strings: a Footer Zone 3
// entry was picked by hand from the global keymap next to the handler that
// implements the key, so the label and the real binding drifted apart the
// moment either side moved. Three instances existed at once --
//
//  1. the Value-Menu advertised "s" over an `o`/`u`-opened menu,
//  2. the Blocking-Picker advertised keys.Toggle's "space/x" although
//     bt-a3a8 (D6) narrowed its toggle to space-only,
//  3. all three search-field pickers advertised keys.Up/keys.Down's "↑/i"
//     and "↓/k" although "i"/"k" are literal, typeable characters there
//     (keyParentPicker's own doc comment says so explicitly).
//
// The remedy is that every context-dependent footer key now comes from ONE
// accessor that the KEY HANDLER matches against too -- the label cannot
// describe a binding the handler does not have, because it IS that binding.
// TestPickerFooterKeysAreReservedNotTyped (footer_binding_source_test.go)
// holds the line generically: any advertised single-rune key that merely
// gets typed into a picker's search query fails the build.
//
// These are deliberately standalone keybind.Bindings, NOT keyMap fields --
// the same reasoning filterMenuCategoryHint documents above: they are
// overlay-LOCAL relabelings of an existing global key, and adding them as
// keyMap fields would trip TestHelpGroupsCoverEveryBindingExactlyOnce.

// pickerNavUpHint/pickerNavDownHint are the ARROW-ONLY nav labels for the
// three pickers that host an always-focused search field (Tag-/Parent-/
// Blocking-Picker). Those handlers match these two bindings (arrows only)
// precisely so "i"/"k" stay typeable inside the query -- so the global
// keys.Up/keys.Down labels ("↑/i", "↓/k") name an alias that does not exist
// in this context and would send the PO's cursor into the search box.
var (
	pickerNavUpHint   = keybind.NewBinding(keybind.WithKeys("up"), keybind.WithHelp("↑", "up"))
	pickerNavDownHint = keybind.NewBinding(keybind.WithKeys("down"), keybind.WithHelp("↓", "down"))
)

// blockingPickerToggleHint is the Blocking-Picker's space-only membership
// toggle -- matched by keyBlockingPicker AND rendered by
// blockingPickerLocalBindings, so the two cannot disagree. Replaces the
// shared keys.Toggle ("space/x Toggle facet"), whose "x" half stopped being
// true for this picker when bt-a3a8 gave it a search field (D6 there), and
// whose "facet" wording never described a blocking relation anyway.
var blockingPickerToggleHint = keybind.NewBinding(keybind.WithKeys(" "), keybind.WithHelp("space", "Toggle blocking"))

// pickerApplyHint/pickerSetHint/pickerDiscardHint are the picker-local
// relabelings of keys.Enter and keys.Back (bean bt-6nuz, PO finding #9).
//
// Same reasoning as blockingPickerToggleHint above, one rung further: the
// KEYS are unchanged (the handlers still match keys.Enter/keys.Back, so a
// rebind stays correct), only the words are. keys.Enter's global "open/
// confirm" and keys.Back's "back" are accurate for a tree row and vague
// here -- in a picker, enter commits a pending multi-select diff and esc
// throws it away, which is precisely the distinction the PO needs before
// pressing either. The pre-bt-6nuz hand-written hint strings already said
// "enter:save"/"enter:set"/"esc:discard"; those verbs were right, they were
// just written next to the render instead of derived, so the OUTER footer
// never got them. Now both surfaces read these.
//
// They are also materially shorter, which is what keeps the hint line on
// ONE row at 80 columns inside the modal (verified by the tmux smoke this
// bean requires).
var (
	pickerApplyHint   = keybind.NewBinding(keybind.WithKeys("enter"), keybind.WithHelp("enter", "save"))
	pickerSetHint     = keybind.NewBinding(keybind.WithKeys("enter"), keybind.WithHelp("enter", "set"))
	pickerDiscardHint = keybind.NewBinding(keybind.WithKeys("esc"), keybind.WithHelp("esc", "discard"))
)

// valueMenuGroupKey returns the binding that OPENS -- and therefore also
// closes -- the value menu for the given group (design decision a3's
// "esc/<key> schliesst", now group-aware; see the a3-Nachtrag in
// ../docs/topics/jira-style-experiment/design-spec.md). keyValueMenu matches
// this, valueMenuLocalBindings renders it, and valueMenuBox's own inline
// hint reads its Help().Key -- three surfaces, one source.
//
// An unrecognized/empty group falls back to keys.Status, mirroring
// valueMenuTitle's own "Set value" defensive fallback: a zero-value model in
// a render-only test must not panic, and `s` is the historical default.
func valueMenuGroupKey(group string) keybind.Binding {
	switch group {
	case "type":
		return keys.Type
	case "priority":
		return keys.Priority
	}
	return keys.Status
}

// valueMenuGroup reports which single group the open value menu is showing
// (B11/B12 made the menu single-group, box_menu_value.go) -- the context
// valueMenuGroupKey needs. "" for a closed/empty menu.
func (m model) valueMenuGroup() string {
	if len(m.menuItems) == 0 {
		return ""
	}
	return m.menuItems[0].group
}

// filterMenuLocalBindings is the filter value menu's own footer set:
// keys.Toggle is the "space: select/toggle" hint, enter applies the cursored
// value and holds the menu open (filterMenuApplyHint).
func filterMenuLocalBindings() []keybind.Binding {
	return []keybind.Binding{keys.Up, keys.Down, keys.Toggle, filterMenuApplyHint, keys.FilterClear, keys.Back}
}

// filterFieldLocalBindings is the footer set while the focus is in a filter
// field (keyFilterField, layout.go): left/right pick the field, enter opens
// its value menu, X clears all facets, esc returns to the list. A focused
// field means a layout with a filter bar, whose ring always has two or more
// targets, so tab and shift+tab are always listed (AC12).
func filterFieldLocalBindings() []keybind.Binding {
	return []keybind.Binding{filterFieldMoveHint, keys.FocusIn, keys.FocusOut, filterFieldOpenHint, keys.FilterClear, keys.Back}
}

// valueMenuLocalBindings is the Value-Menu overlay's own footer set
// (epic-E7-plan.md Task 7 Step 6). The group's OWN key doubles as a close
// alias here (keyValueMenu, box_menu_value.go: opened by s/t/p, ALSO closes
// on a second press of that same key, like Back) -- a genuine local binding
// of this overlay, not a stray global leaking through.
//
// bean bt-z4w7: `group` is what makes the label true. This used to hardcode
// keys.Status, so a Type-/Priority-Menu opened with the Type/Priority key still told the PO to
// press `s` -- and, worse, keyValueMenu really did accept `s` there, because
// it matched the same hardcoded binding. Both sides now read
// valueMenuGroupKey(group).
func valueMenuLocalBindings(group string) []keybind.Binding {
	return []keybind.Binding{keys.Up, keys.Down, keys.Enter, valueMenuGroupKey(group), keys.Back}
}

// tagPickerLocalBindings is the Tag-Picker overlay's own footer set.
//
// DEVIATION from epic-E7-plan.md Task 7 Step 6's literal text (which lumps
// Tag-/Parent-/Blocking-Picker into ONE Toggle-free {Up,Down,Enter,Back}
// set): keyTagPicker (box_picker_tag.go) actually wires a toggle. Omitting
// it here would silently hide a real, working key and leave Q04's own
// general wording ("wenn ein Form/Overlay aktiv ist ... inkl. 'space:
// select/toggle'") only half addressed -- Q04's PO example (the Filter-Menu)
// was illustrative, not exhaustive.
//
// keys.TagToggle, NOT keys.Toggle (ERRATUM/D01-Nachtrag, bean bt-9ipw
// Review-R1 B01): inside the picker's always-focused search field, "x" is a
// literal, typeable character -- only space toggles there. Advertising the
// shared "space/x" Toggle label here would mislead exactly the way the
// stale NewTag hint (below) would have.
//
// keys.NewTag REMOVED (bean bt-9ipw, US-07-Reopen 2026-07-17, D01): the
// former separate `n`-gated free-text new-tag sub-mode this hint used to
// point at is GONE -- D01 consolidated the Tag-Picker into ONE always-
// focused search field, so "n" is now just a literal, typeable character
// (e.g. filtering for a tag containing "n") rather than a picker command.
// Advertising it here would be actively misleading post-consolidation.
//
// enter/esc carry the picker verbs (save/discard) as relabelings of
// keys.Enter/keys.Back, like pickerApplyHint/pickerDiscardHint (KEY-15/16).
//
// bean bt-z4w7: nav is pickerNavUpHint/pickerNavDownHint, not keys.Up/
// keys.Down -- "i"/"k" are typeable search characters here for exactly the
// same reason "x" is (keyTagPicker matches pickerNavUpHint/pickerNavDownHint).
func tagPickerLocalBindings() []keybind.Binding {
	return []keybind.Binding{pickerNavUpHint, pickerNavDownHint, keys.TagToggle, relabel(keys.Enter, "save"), relabel(keys.Back, "discard")}
}

// parentPickerLocalBindings is the Parent-Picker overlay's own footer set
// (epic-E7-plan.md Task 7 Step 6, literal) -- genuinely Toggle-free:
// keyParentPicker (box_picker_parent.go) is a single-select list, no
// space/x case at all.
//
// bean bt-z4w7: arrow-only nav labels, see tagPickerLocalBindings.
// bean bt-6nuz: enter/esc carry the picker-local verbs (pickerSetHint/
// pickerDiscardHint) -- the Parent-Picker SETS a parent, it does not
// "open/confirm" one.
func parentPickerLocalBindings() []keybind.Binding {
	return []keybind.Binding{pickerNavUpHint, pickerNavDownHint, pickerSetHint, pickerDiscardHint}
}

// blockingPickerLocalBindings mirrors tagPickerLocalBindings' own Toggle
// deviation -- keyBlockingPicker (box_picker_blocking.go) also wires a
// multi-select membership toggle (toggleBlockPending).
//
// bean bt-z4w7: that toggle is blockingPickerToggleHint (space-only), NOT
// the shared keys.Toggle this list used to advertise. bt-a3a8 (D6) gave
// this picker a search field and dropped "x" from its toggle so the letter
// stays typeable -- the footer kept saying "space/x Toggle facet" for a key
// combination that no longer existed. Nav is arrow-only for the same
// reason (see tagPickerLocalBindings).
// bean bt-6nuz: enter/esc carry the picker-local verbs (pickerApplyHint/
// pickerDiscardHint) -- enter commits the pending diff, esc discards it.
func blockingPickerLocalBindings() []keybind.Binding {
	return []keybind.Binding{pickerNavUpHint, pickerNavDownHint, blockingPickerToggleHint, pickerApplyHint, pickerDiscardHint}
}

// confirmGateLocalBindings is the shared footer set for the two Confirm-Gate
// overlays (Create/Delete).
//
// GAP-FILL, not literally named by epic-E7-plan.md Task 7 Step 6: that
// step's overlay-specific-set enumeration only names Value-Menu and
// Tag-/Parent-/Blocking-Picker, leaving overlayCreateConfirm/
// overlayDeleteConfirm -- two more real `m.overlay != overlayNone` values
// (types.go) -- without an assigned set. Both keyCreateConfirm
// (box_confirm_create.go) and keyDeleteConfirm (box_confirm_delete.go)
// really only answer to Enter/Back (their own modal body already bakes in
// the destructive/constructive verb, e.g. "enter: delete permanently" --
// this base-view fallback intentionally stays generic).
func confirmGateLocalBindings() []keybind.Binding {
	return []keybind.Binding{keys.Confirm, keys.Cancel}
}

// searchLocalBindings is the inline Tree/Ready search input's own footer
// set while active (m.searchActive, keySearchInput, update.go) --
// epic-E7-plan.md Task 7 Step 6, literal.
func searchLocalBindings() []keybind.Binding {
	return []keybind.Binding{keys.Enter, keys.Back}
}

// paletteLocalBindings/helpLocalBindings are deliberately minimal base-view
// fallbacks (epic-E7-plan.md Task 7 Step 6, literal): paletteBox/helpBox
// (overlay_palette.go/overlay_shortcuts.go) already bake their own complete
// hint into their OWN modalPanel footer argument (non-empty, unlike the
// overlays above) -- the plan still names a base-view fallback for both, so
// one exists here too, kept intentionally short since the modal's own hint
// is the primary surface.
func paletteLocalBindings() []keybind.Binding { return []keybind.Binding{keys.Enter, keys.Back} }
func helpLocalBindings() []keybind.Binding    { return []keybind.Binding{keys.Back} }

// overlayLocalBindings dispatches m.overlay to its own footer set --
// extracted helper for contextualLocalHint's overlay case, below. A method
// on model (bean bt-z4w7) rather than a free function taking overlayID: the
// Value-Menu's set now depends on WHICH group is open, which only the model
// knows (m.valueMenuGroup()).
func (m model) overlayLocalBindings() []keybind.Binding {
	switch m.overlay {
	case overlayFilterMenu:
		return filterMenuLocalBindings()
	case overlayValueMenu:
		return valueMenuLocalBindings(m.valueMenuGroup())
	case overlayTagPicker:
		return tagPickerLocalBindings()
	case overlayParentPicker:
		return parentPickerLocalBindings()
	case overlayBlockingPicker:
		return blockingPickerLocalBindings()
	case overlayCreateConfirm, overlayDeleteConfirm:
		return confirmGateLocalBindings()
	case overlayTaskOutput:
		return taskOutputLocalBindings()
	case overlayWavesLevel:
		return []keybind.Binding{keys.Up, keys.Down, relabel(keys.Enter, "open level"), keys.Back}
	}
	return nil
}

// formLocalBindings is the open huh form's footer set: enter moves to the
// next field or saves, esc cancels. Labels derive from keys.Enter/keys.Back.
func formLocalBindings() []keybind.Binding {
	return []keybind.Binding{relabel(keys.Enter, "next/save"), relabel(keys.Back, "cancel")}
}

// captureBindings returns the footer set of the capture state that owns input
// right now, ok=false when no state captures. Every view's footer reads it, so
// a view's own keys never show while a capture state is open (KEY-15/KEY-16).
// Capture states: quit confirm, form, node-action overlay, search input,
// Command-Center, help, focused filter field.
//
// The order is its OWN choice for footer display, NOT a mirror of handleKey's
// dispatch order (update.go). Harmless in practice since the capture states
// are mutually exclusive, but the two orderings must not be conflated
// (T7-Review I03, bean bt-dsog).
func (m model) captureBindings() (bs []keybind.Binding, ok bool) {
	switch {
	case m.confirmQuit:
		return confirmGateLocalBindings(), true
	case m.form != nil:
		return formLocalBindings(), true
	case m.overlay != overlayNone:
		return m.overlayLocalBindings(), true
	case m.searchActive:
		return searchLocalBindings(), true
	case m.paletteOpen:
		return paletteLocalBindings(), true
	case m.helpOpen:
		return helpLocalBindings(), true
	case m.filterFocus:
		return filterFieldLocalBindings(), true
	}
	return nil, false
}

// contextualLocalHint is Footer Zone 3's single source for BOTH
// Chrome-calling views (roadmapRepoChrome/view_roadmap_repo.go,
// readyChrome/view_roadmap_ready.go): view-local (viewLocal) in the
// normal state, but swaps to the active capture state's OWN bindings the
// instant one fully captures input (Q04-Antwort, PO-Nachtrag 5).
func (m model) contextualLocalHint(viewLocal []keybind.Binding) string {
	if bs, ok := m.captureBindings(); ok {
		return renderBindings(bs)
	}
	return renderBindings(viewLocal)
}

// toastDismissHint is the footer label for esc while a sticky toast is the
// only thing esc could close (escDismissesToast); a standalone binding for the
// same reason as the picker hints above.
var toastDismissHint = keybind.NewBinding(keybind.WithKeys("esc"), keybind.WithHelp("esc", "dismiss"))

// roadmapNavMinGap is the least blank run between the left footer list and
// the right-aligned roadmap navigation hint; below it the hint is dropped.
const roadmapNavMinGap = 3

// roadmapNavHint is the right-aligned footer block of the roadmap tree: the
// sibling and fold keys (beans-clfo). Keys come from the real bindings
// (keys.PrevSibling ... keys.CollapseAll), only the short labels are local.
// Empty outside the Roadmap tree (flat, Ready) and while any capture state
// owns the left footer (same cases as contextualLocalHint).
func (m model) roadmapNavHint() string {
	if _, capturing := m.captureBindings(); m.view != viewRoadmapRepo || m.flatView || capturing {
		return ""
	}
	pair := func(a, b keybind.Binding, desc string) keybind.Binding {
		return keybind.NewBinding(keybind.WithKeys(append(a.Keys(), b.Keys()...)...),
			keybind.WithHelp(a.Help().Key+" "+b.Help().Key, desc))
	}
	return renderBindings([]keybind.Binding{
		pair(keys.PrevSibling, keys.NextSibling, "sibling"),
		pair(keys.ExpandNode, keys.CollapseNode, "open/close"),
		pair(keys.ExpandAll, keys.CollapseAll, "all open/close"),
	})
}

// withRoadmapNavHint right-aligns roadmapNavHint on the LAST footer line (the
// footer wraps when the left list is long). It only pads: footer height and
// the left text stay as roadmapRepoChrome built them (clickPaneGeometry sees
// the same height). No room on that line: the block is dropped, never the
// left list.
func (m model) withRoadmapNavHint(localKeys string, innerW int) string {
	right := m.roadmapNavHint()
	if right == "" {
		return localKeys
	}
	cut := strings.LastIndex(localKeys, "\n") + 1
	gap := innerW - ansi.StringWidth(localKeys[cut:]) - ansi.StringWidth(right)
	if gap < roadmapNavMinGap {
		return localKeys
	}
	return localKeys + strings.Repeat(" ", gap) + right
}
