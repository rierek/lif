package tui

// context.go — Yank's clipboard text. `y` is a prefix (update.go handleKey,
// yankPrefixKey); the second key picks a format of pkg/copytext for the focused
// item: yy full, ym meta, yt meta + toc, yi line, yl list, yf list with the
// full files. yl and yf name the direct children the active search, facets and
// archive visibility keep (yankChildren).

import (
	"strings"

	"github.com/rierek/lif/internal/tui/data"
	"github.com/rierek/lif/pkg/copytext"
	"github.com/rierek/lif/pkg/item"
)

// yankChildren returns the direct children of parentID that pass the same
// membership test as the flat roadmap list (flatMatchGroup), in idx.Children
// order. Folds, scroll position and Ready membership do not constrain it.
func (m model) yankChildren(parentID string) []*item.Item {
	if m.idx == nil {
		return nil
	}
	grouped := strings.TrimSpace(m.searchPrefixRest) != ""
	target := m.searchTarget()
	var out []*item.Item
	for _, c := range m.idx.Children[parentID] {
		if m.flatMatchGroup(target, c, grouped) != groupNone {
			out = append(out, c)
		}
	}
	return out
}

// yankText renders b in format f: yy lists every child, yl and yf the shown ones.
func yankText(idx *data.Index, b *item.Item, f copytext.Format, shown []*item.Item) (string, error) {
	if f == copytext.Full {
		shown = idx.Children[b.ID]
	}
	return copytext.Text(data.ActiveConfig(), f, b, shown)
}
