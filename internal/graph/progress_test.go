package graph

import (
	"context"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/roadmap"
)

// The subscription sends the whole list first, then again only when a change
// alters a number.
func TestProgressChangedFollowsTheStore(t *testing.T) {
	resolver, core := setupTestResolver(t)
	if err := core.StartWatching(); err != nil {
		t.Fatal(err)
	}
	defer core.Unwatch()
	for _, b := range []*item.Item{
		{ID: "e", Slug: "e", Title: "E", Status: "todo", Type: "epic"},
		{ID: "t", Slug: "t", Title: "T", Status: "todo", Type: "task", Parent: "e"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ch, err := resolver.Subscription().ProgressChanged(ctx)
	if err != nil {
		t.Fatal(err)
	}
	want := func(what string, completed, total int) {
		t.Helper()
		got, ok := recvWithin(t, ch, 2*time.Second, what)
		if !ok || len(got) != 1 || *got[0] != (roadmap.Progress{ID: "e", Completed: completed, Total: total}) {
			t.Fatalf("%s = %+v, want e at %d of %d", what, got, completed, total)
		}
	}
	want("first list", 0, 1)

	// A title change alters no number and sends nothing.
	task, err := core.Get("t")
	if err != nil {
		t.Fatal(err)
	}
	task.Title = "Renamed"
	if err := core.Update(task, nil); err != nil {
		t.Fatal(err)
	}
	select {
	case got := <-ch:
		t.Fatalf("list after a title change = %+v, want none", got)
	case <-time.After(300 * time.Millisecond):
	}
	task.Status = "completed"
	if err := core.Update(task, nil); err != nil {
		t.Fatal(err)
	}
	want("list after the close", 1, 1)
}
