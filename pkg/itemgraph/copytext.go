package itemgraph

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/rierek/lif/pkg/copytext"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// MaxCopyBytes bounds one copy text: it goes to a clipboard, it is no export.
const MaxCopyBytes = 4 << 20

var copyFormats = map[model.CopyFormat]copytext.Format{
	model.CopyFormatFull:     copytext.Full,
	model.CopyFormatMeta:     copytext.Meta,
	model.CopyFormatToc:      copytext.TOC,
	model.CopyFormatLine:     copytext.Line,
	model.CopyFormatList:     copytext.List,
	model.CopyFormatListFull: copytext.ListFull,
}

// CopyText renders the items in one format of pkg/copytext, the text the TUI
// yank gives in its default view: LIST and LIST_FULL name the direct children
// whose status is no archive status. LINE takes up to MaxBatchChanges items and
// gives one line each in the order of ids; every other format takes one.
func (r *CoreResolver) CopyText(ctx context.Context, ids []string, format model.CopyFormat) (string, error) {
	f := copyFormats[format]
	switch {
	case len(ids) == 0 || len(ids) > MaxBatchChanges:
		return "", itemcore.Invalid("copyText takes 1 to %d items, got %d", MaxBatchChanges, len(ids))
	case len(ids) > 1 && f != copytext.Line:
		return "", itemcore.Invalid("copyText takes one item for %s, got %d", format, len(ids))
	}
	cfg := r.Core.Config()
	tooLarge := itemcore.Invalid("the text is larger than %d MiB; pick a smaller format or fewer items", MaxCopyBytes>>20)
	var out strings.Builder
	for _, id := range ids {
		it, err := r.Core.Get(id)
		if err != nil {
			return "", fmt.Errorf("%s: %w", id, err)
		}
		var children []*item.Item
		if f == copytext.Full || f == copytext.List || f == copytext.ListFull {
			if children, err = r.ItemChildren(ctx, it, nil); err != nil {
				return "", err
			}
			if f != copytext.Full {
				children = slices.DeleteFunc(children, func(c *item.Item) bool { return cfg.IsArchiveStatus(c.Status) })
			}
		}
		// The bodies a text holds are its bulk: too many are refused before anything is rendered.
		bodies := 0
		if f == copytext.Full || f == copytext.ListFull {
			bodies = len(it.Body)
		}
		if f == copytext.ListFull {
			for _, c := range children {
				bodies += len(c.Body)
			}
		}
		if out.Len()+bodies > MaxCopyBytes {
			return "", tooLarge
		}
		text, err := copytext.Text(cfg, f, it, children)
		if err != nil {
			return "", err
		}
		if out.Len()+len(text) > MaxCopyBytes {
			return "", tooLarge
		}
		out.WriteString(text)
	}
	return out.String(), nil
}
