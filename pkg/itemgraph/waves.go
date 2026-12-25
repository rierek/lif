package itemgraph

import (
	"context"
	"fmt"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
	"github.com/rierek/lif/pkg/waves"
)

// Waves returns the Waves board of the direct children of item id, the layout
// the TUI draws. An item without children gives an empty board; an unknown ID
// is an error.
func (r *CoreResolver) Waves(ctx context.Context, id string) (*model.Waves, error) {
	root, err := r.Core.Get(id)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", id, err)
	}
	l := r.wavesLayout(root.ID)
	out := &model.Waves{Nodes: make([]*model.WaveNode, 0, len(l.Cards)), Edges: make([]*model.WaveEdge, len(l.Edges))}
	for _, column := range l.Columns {
		for _, id := range column {
			c := l.ByID[id]
			out.Nodes = append(out.Nodes, &model.WaveNode{Item: c.Item, Column: c.Col, Row: c.Row, Critical: c.Critical})
		}
	}
	for i, e := range l.Edges {
		out.Edges[i] = &model.WaveEdge{From: e.From, To: e.To, Hidden: e.Hidden, Lifted: e.Lifted, Critical: e.Critical}
	}
	return out, nil
}

// wavesLayout lays out the children of rootID from one snapshot of the store,
// so that cards and edges fit together.
func (r *CoreResolver) wavesLayout(rootID string) *waves.Layout {
	all := r.Core.All()
	items := make(map[string]*item.Item, len(all))
	for _, it := range all {
		items[it.ID] = it
	}
	return waves.Build(items, rootID, r.validationConfig().IsArchiveStatus)
}
