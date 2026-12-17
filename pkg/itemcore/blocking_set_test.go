package itemcore

import (
	"fmt"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/item"
)

// blockingFixture: both link directions, resolved blockers, a parent chain.
func blockingFixture() []*item.Item {
	return []*item.Item{
		{ID: "root", Slug: "root", Title: "Root", Status: "todo"},
		{ID: "mid", Slug: "mid", Title: "Mid", Status: "todo", Parent: "root", BlockedBy: []string{"gate"}},
		{ID: "leaf", Slug: "leaf", Title: "Leaf", Status: "todo", Parent: "mid"},
		{ID: "gate", Slug: "gate", Title: "Gate", Status: "todo"},
		{ID: "pusher", Slug: "pusher", Title: "Pusher", Status: "todo", Blocking: []string{"target"}},
		{ID: "target", Slug: "target", Title: "Target", Status: "todo"},
		{ID: "done", Slug: "done", Title: "Done", Status: "completed", Blocking: []string{"free"}},
		{ID: "free", Slug: "free", Title: "Free", Status: "todo", BlockedBy: []string{"done"}},
		{ID: "ghost", Slug: "ghost", Title: "Ghost", Status: "todo", BlockedBy: []string{"missing"}},
	}
}

func TestBlockedIDsMatchesIsBlocked(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()
	for _, b := range blockingFixture() {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	blocked := core.BlockedIDs()
	for _, b := range core.All() {
		if got, want := blocked[b.ID], core.IsBlocked(b.ID); got != want {
			t.Errorf("BlockedIDs[%s] = %v, IsBlocked = %v", b.ID, got, want)
		}
	}
	for _, id := range []string{"mid", "leaf", "target"} {
		if !blocked[id] {
			t.Errorf("%s should be blocked", id)
		}
	}
	for _, id := range []string{"root", "gate", "free", "ghost"} {
		if blocked[id] {
			t.Errorf("%s should not be blocked", id)
		}
	}
}

func TestActiveBlockingCountsBothDirectionsAndOnlyActiveBlockers(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()
	for _, b := range blockingFixture() {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	got := core.ActiveBlocking()
	if !got["gate"]["mid"] {
		t.Errorf("gate blocks mid through mid's blocked_by only: %v", got)
	}
	if !got["pusher"]["target"] {
		t.Errorf("pusher blocks target through its own blocking field: %v", got)
	}
	if len(got["done"]) != 0 {
		t.Errorf("a completed item is no active blocker: %v", got["done"])
	}
	if len(got) != 2 {
		t.Errorf("blockers = %v, want only gate and pusher", got)
	}
}

// TestBlockedIDsSpeed: the isBlocked set is one pass, not one scan per item.
func TestBlockedIDsSpeed(t *testing.T) {
	if testing.Short() {
		t.Skip("generated 6000-item store")
	}
	core, _ := setupTestCore(t)
	defer core.Close()
	for i := 0; i < 6000; i++ {
		b := &item.Item{ID: fmt.Sprintf("g%04d", i), Slug: fmt.Sprintf("g%04d", i), Title: "item", Status: "todo"}
		if i > 0 && i%3 == 0 {
			b.BlockedBy = []string{fmt.Sprintf("g%04d", i-1)}
		}
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	start := time.Now()
	blocked := core.BlockedIDs()
	d := time.Since(start)
	if len(blocked) != 1999 {
		t.Errorf("blocked = %d, want 1999", len(blocked))
	}
	t.Logf("BlockedIDs on 6000 items: %v", d)
	if d > 50*time.Millisecond {
		t.Errorf("BlockedIDs on 6000 items took %v, want <= 50ms", d)
	}
}
