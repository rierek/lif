package tui

import (
	"context"
	"testing"

	"github.com/rierek/lif/pkg/copytext"
	gqlmodel "github.com/rierek/lif/pkg/itemgraph/model"
)

// TestCopyTextFieldEqualsYank: the server field (the web UI's Copy) gives the
// bytes the TUI yanks in its default view, over one store.
func TestCopyTextFieldEqualsYank(t *testing.T) {
	store := newTestStore(t, yankGoldenBeans()...)
	m := fixtureModel(t, store.Items())
	for format, f := range map[gqlmodel.CopyFormat]copytext.Format{
		gqlmodel.CopyFormatFull: copytext.Full, gqlmodel.CopyFormatMeta: copytext.Meta, gqlmodel.CopyFormatToc: copytext.TOC,
		gqlmodel.CopyFormatLine: copytext.Line, gqlmodel.CopyFormatList: copytext.List, gqlmodel.CopyFormatListFull: copytext.ListFull,
	} {
		for _, id := range []string{"ep-1", "tk-1", "un-1"} {
			want, err := yankText(m.idx, m.idx.ByID[id], f, m.yankChildren(id))
			if err != nil {
				t.Fatal(err)
			}
			got, err := store.Resolver.CopyText(context.Background(), []string{id}, format)
			if err != nil {
				t.Fatal(err)
			}
			if got != want {
				t.Errorf("%s %s differs\n--- field ---\n%s\n--- yank ---\n%s", format, id, got, want)
			}
		}
	}
}
