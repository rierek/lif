package tui

// list_empty.go — FBK-18: a list without rows names its state and the next step.

import (
	"strings"

	"github.com/rierek/lif/internal/tui/theme"
)

// emptyListRows are the rows Tree, flat list and Ready show instead of items.
func (m model) emptyListRows(width int) []string {
	var text string
	switch {
	case m.idx == nil && m.err != "":
		return nil // the load failed; its toast says why
	case m.idx == nil || m.searchBleveLoading:
		text = "(loading…)"
	case len(m.idx.ByID) == 0:
		text = "(no items yet -- " + hk(keys.Create) + ": create one)"
	case m.treeActive():
		// X clears the facets in one step; a search query needs esc.
		back := keys.Back
		if !m.treeSearchActive() {
			back = keys.FilterClear
		}
		text = "(no matches -- the filter hides all items, " + hk(back) + ": clear)"
	case m.view == viewReady:
		text = "(nothing is ready -- " + hk(keys.FlatList) + ": all items)"
	default:
		text = "(no open items -- " + hk(keys.Create) + ": create one)"
	}
	rows := strings.Split(wrapText(text, width-2), "\n")
	for i, r := range rows {
		rows[i] = "  " + theme.Muted.Render(r)
	}
	return rows
}
