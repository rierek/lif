package commands

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

// The API has no field of its own for the next item: the first ID of the ready
// filter has to be what lif next shows, manual order and priority included.
func TestNextIsTheFirstReadyID(t *testing.T) {
	setupNextTest(t)
	resetNextFlags(t)
	for _, b := range []*item.Item{
		{ID: "urgent", Slug: "urgent", Title: "Urgent", Status: "todo", Type: "task", Priority: "critical"},
		{ID: "placed", Slug: "placed", Title: "Placed", Status: "todo", Type: "task", Priority: "low", Order: "a0"},
		{ID: "busy", Slug: "busy", Title: "Busy", Status: "in-progress", Type: "task", Priority: "critical"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}

	ready := true
	ids, err := newResolver().ItemIDs(context.Background(), &model.ItemFilter{Ready: &ready})
	if err != nil {
		t.Fatal(err)
	}
	nextJSON = true
	var shown struct {
		ID string `json:"id"`
	}
	out := captureNextStdout(t, func() {
		if err := nextCmd.RunE(nextCmd, nil); err != nil {
			t.Fatal(err)
		}
	})
	if err := json.Unmarshal(out, &shown); err != nil {
		t.Fatalf("decoding %s: %v", out, err)
	}
	if len(ids) != 2 || ids[0] != shown.ID {
		t.Errorf("ready IDs = %v, lif next shows %q", ids, shown.ID)
	}
}
