package commands

import (
	"strings"
	"testing"

	"github.com/99designs/gqlgen/client"
	"github.com/99designs/gqlgen/graphql/handler"
	"github.com/99designs/gqlgen/graphql/handler/transport"

	"github.com/rierek/lif/internal/graph"
	"github.com/rierek/lif/pkg/itemgraph"
)

func TestPlaceItemMutation(t *testing.T) {
	_, children := setupOrderTestUnordered(t, 3)
	es := graph.NewExecutableSchema(graph.Config{Resolvers: &graph.Resolver{CoreResolver: &itemgraph.CoreResolver{Core: core}}})
	h := handler.New(es)
	h.AddTransport(transport.POST{})
	h.SetErrorPresenter(presentGraphQLError)
	c := client.New(h)

	place := func(position, ifMatch string) (string, error) {
		var resp struct{ PlaceItem struct{ Order string } }
		err := c.Post(`mutation($id: ID!, $position: Placement!, $ifMatch: String!) {
			placeItem(id: $id, position: $position, ifMatch: $ifMatch) { order }
		}`, &resp, client.Var("id", children[0].ID), client.Var("position", position), client.Var("ifMatch", ifMatch))
		return resp.PlaceItem.Order, err
	}

	for _, position := range []string{"BEFORE", "AFTER"} {
		if _, err := place(position, children[0].ETag()); err == nil || !strings.Contains(err.Error(), "VALIDATION_ERROR") {
			t.Errorf("%s without anchorId: err = %v, want VALIDATION_ERROR", position, err)
		}
	}
	if _, err := place("DOWN", "stale"); err == nil || !strings.Contains(err.Error(), "CONFLICT") {
		t.Errorf("stale ifMatch: err = %v, want CONFLICT", err)
	}
	if order, err := place("DOWN", children[0].ETag()); err != nil || order == "" {
		t.Errorf("DOWN: order = %q, err = %v", order, err)
	}
}
