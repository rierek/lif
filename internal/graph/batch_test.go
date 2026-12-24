package graph

import (
	"context"
	"testing"

	"github.com/rierek/lif/pkg/itemgraph"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func TestMutationUpdateItems(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	mr := resolver.Mutation()
	createTestItem(t, core, "u-1", "One", "todo")
	createTestItem(t, core, "u-2", "Two", "todo")
	one, two := "First", "Second"

	got, err := mr.UpdateItems(ctx, []*model.ItemChangeInput{
		{ID: "u-2", Input: &model.UpdateItemInput{Title: &two}},
		{ID: "u-1", Input: &model.UpdateItemInput{Title: &one}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].ID != "u-2" || got[0].Title != "Second" || got[1].Title != "First" {
		t.Errorf("result = %v, want the items in input order", got)
	}

	stale := "0123456789abcdef"
	_, err = mr.UpdateItems(ctx, []*model.ItemChangeInput{
		{ID: "u-1", Input: &model.UpdateItemInput{Title: &two, IfMatch: &stale}},
	})
	if _, ok := err.(*itemgraph.BatchError); !ok {
		t.Errorf("error = %T %v, want *itemgraph.BatchError", err, err)
	}
}
