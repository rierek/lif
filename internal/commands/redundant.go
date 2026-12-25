package commands

import (
	"slices"

	"github.com/rierek/lif/pkg/item"
)

// blockingEdges returns the blocks edges of edges as ordering edges: To waits
// for From. Parent edges never count.
func blockingEdges(edges []graphEdge) []item.Edge {
	var out []item.Edge
	for _, e := range edges {
		if e.Relation == relBlocks {
			out = append(out, item.Edge{From: e.From, To: e.To})
		}
	}
	return out
}

// withoutRedundantBlocks drops from edges every blocks edge that the helper
// reports for fullEdges, the blocks edges of the whole store. Judging on the
// full store keeps the verdict independent of scope and --relation.
func withoutRedundantBlocks(edges, fullEdges []graphEdge) []graphEdge {
	redundant := make(map[graphEdge]bool)
	for _, r := range item.RedundantEdges(blockingEdges(fullEdges)) {
		redundant[graphEdge{From: r.From, To: r.To, Relation: relBlocks}] = true
	}
	return slices.DeleteFunc(slices.Clone(edges), func(e graphEdge) bool { return redundant[e] })
}
