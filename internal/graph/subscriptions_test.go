package graph

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/rierek/lif/internal/agent"
	"github.com/rierek/lif/pkg/itemgraph/model"
	"github.com/rierek/lif/pkg/views"
)

// recvWithin returns the next value from ch, or fails the test.
func recvWithin[T any](t *testing.T, ch <-chan T, d time.Duration, what string) (T, bool) {
	t.Helper()
	select {
	case v, ok := <-ch:
		return v, ok
	case <-time.After(d):
		var zero T
		t.Fatalf("timed out waiting for %s", what)
		return zero, false
	}
}

// TestSubscriptionsWithoutManagers pins the behaviour of a server started
// without the optional managers — the CLI's GraphQL surface runs that way.
// Each subscription has to hand back a channel that is simply closed, not a nil
// channel (blocks forever) and not a panic.
func TestSubscriptionsWithoutManagers(t *testing.T) {
	resolver, _ := setupTestResolver(t)
	sr := resolver.Subscription()
	ctx := context.Background()

	t.Run("agentSessionChanged", func(t *testing.T) {
		ch, err := sr.AgentSessionChanged(ctx, "bean-1")
		if err != nil {
			t.Fatalf("AgentSessionChanged() error = %v", err)
		}
		if _, ok := recvWithin(t, ch, time.Second, "the closed channel"); ok {
			t.Error("expected a closed channel, got a value")
		}
	})

	t.Run("activeAgentStatuses", func(t *testing.T) {
		ch, err := sr.ActiveAgentStatuses(ctx)
		if err != nil {
			t.Fatalf("ActiveAgentStatuses() error = %v", err)
		}
		if _, ok := recvWithin(t, ch, time.Second, "the closed channel"); ok {
			t.Error("expected a closed channel, got a value")
		}
	})

	t.Run("worktreesChanged", func(t *testing.T) {
		ch, err := sr.WorktreesChanged(ctx)
		if err != nil {
			t.Fatalf("WorktreesChanged() error = %v", err)
		}
		if _, ok := recvWithin(t, ch, time.Second, "the closed channel"); ok {
			t.Error("expected a closed channel, got a value")
		}
	})
}

// TestAgentSessionChangedResetsAfterClear covers the explicit empty payload:
// once a session is cleared the subscriber must be told, with an idle session
// carrying no messages, so the UI resets instead of showing the old transcript.
func TestAgentSessionChangedResetsAfterClear(t *testing.T) {
	mgr := agent.NewManager("", nil)
	defer mgr.Shutdown()
	resolver := &Resolver{AgentMgr: mgr}
	sr := resolver.Subscription()

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	const itemID = "bean-cleared"
	mgr.AddInfoMessage(itemID, "something happened")

	ch, err := sr.AgentSessionChanged(ctx, itemID)
	if err != nil {
		t.Fatalf("AgentSessionChanged() error = %v", err)
	}

	first, _ := recvWithin(t, ch, 2*time.Second, "the initial session state")
	if len(first.Messages) != 1 {
		t.Fatalf("initial state has %d messages, want 1", len(first.Messages))
	}

	if err := mgr.ClearSession(itemID); err != nil {
		t.Fatalf("ClearSession() error = %v", err)
	}

	after, _ := recvWithin(t, ch, 2*time.Second, "the reset session state")
	if after == nil {
		t.Fatal("received a nil session after the clear")
	}
	if after.ItemID != itemID {
		t.Errorf("ItemID = %q, want %q", after.ItemID, itemID)
	}
	if after.Status != model.AgentSessionStatusIdle {
		t.Errorf("Status = %v, want %v", after.Status, model.AgentSessionStatusIdle)
	}
	if len(after.Messages) != 0 {
		t.Errorf("reset state has %d messages, want 0", len(after.Messages))
	}
}

// TestSubscriptionsStopOnContextCancel makes sure a disconnecting client takes
// the forwarding goroutine and its upstream subscription with it.
func TestSubscriptionsStopOnContextCancel(t *testing.T) {
	t.Run("beanChanged", func(t *testing.T) {
		resolver, _ := setupTestResolver(t)
		sr := resolver.Subscription()
		ctx, cancel := context.WithCancel(context.Background())

		ch, err := sr.ItemChanged(ctx, nil, nil)
		if err != nil {
			t.Fatalf("ItemChanged() error = %v", err)
		}

		cancel()
		for {
			v, ok := recvWithin(t, ch, 2*time.Second, "the channel to close")
			if !ok {
				return
			}
			_ = v
		}
	})

	t.Run("agentSessionChanged", func(t *testing.T) {
		mgr := agent.NewManager("", nil)
		defer mgr.Shutdown()
		resolver := &Resolver{AgentMgr: mgr}
		sr := resolver.Subscription()
		ctx, cancel := context.WithCancel(context.Background())

		const itemID = "bean-cancel"
		ch, err := sr.AgentSessionChanged(ctx, itemID)
		if err != nil {
			t.Fatalf("AgentSessionChanged() error = %v", err)
		}

		cancel()
		// Nudge the goroutine so it observes the cancelled context.
		mgr.AddInfoMessage(itemID, "after cancel")

		for {
			v, ok := recvWithin(t, ch, 2*time.Second, "the channel to close")
			if !ok {
				return
			}
			_ = v
		}
	})
}

// TestItemChangedResyncsAfterOverflow covers the recovery path for a client
// that fell behind: itemcore drops its events, marks it for resync, and the
// resolver answers with a fresh full snapshot instead of leaving the client on
// an incomplete history.
func TestItemChangedResyncsAfterOverflow(t *testing.T) {
	resolver, core := setupTestResolver(t)
	sr := resolver.Subscription()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	// Enough items that archiving them all outruns both buffers (16 in
	// itemcore, 64 in the resolver).
	const itemCount = 200
	for i := range itemCount {
		createTestItem(t, core, fmt.Sprintf("overflow-%03d", i), fmt.Sprintf("Bean %d", i), "todo")
	}

	// includeArchived: the test archives every item, and the resync snapshot
	// of a plain subscriber would rightly be empty.
	ch, err := sr.ItemChanged(ctx, nil, new(true))
	if err != nil {
		t.Fatalf("ItemChanged() error = %v", err)
	}

	// Produce events without reading any of them.
	for i := range itemCount {
		if err := core.Archive(fmt.Sprintf("overflow-%03d", i)); err != nil {
			t.Fatalf("Archive() error = %v", err)
		}
	}

	sawSnapshot := false
	for !sawSnapshot {
		event, _ := recvWithin(t, ch, 5*time.Second, "a resync snapshot")
		if event.Type == model.ChangeTypeInitialSnapshot {
			sawSnapshot = true
			if len(event.Items) == 0 {
				t.Error("resync snapshot carried no beans")
			}
		}
	}
}

// noValueWithin fails when ch delivers a value within d.
func noValueWithin[T any](t *testing.T, ch <-chan T, d time.Duration, what string) {
	t.Helper()
	select {
	case v, ok := <-ch:
		if ok {
			t.Fatalf("unexpected %s: %v", what, v)
		}
		t.Fatalf("channel closed while expecting no %s", what)
	case <-time.After(d):
	}
}

func TestItemIdsChanged(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	// Create reaches subscribers through the file watcher.
	if err := core.StartWatching(); err != nil {
		t.Fatalf("StartWatching() error = %v", err)
	}
	defer core.Unwatch()

	createTestItem(t, core, "t1", "Todo one", "todo")
	filter := &model.ItemFilter{Status: []string{"todo"}}

	ch, err := resolver.Subscription().ItemIdsChanged(ctx, filter)
	if err != nil {
		t.Fatalf("ItemIdsChanged() error = %v", err)
	}

	got, _ := recvWithin(t, ch, time.Second, "the initial set")
	if !slices.Equal(got, []string{"t1"}) {
		t.Fatalf("initial set = %v, want [t1]", got)
	}

	// The create above may still be in flight through the watcher; it must not
	// send a second copy of the initial set.
	// A change outside the filter leaves the set alone.
	createTestItem(t, core, "d1", "Done one", "completed")
	noValueWithin(t, ch, 300*time.Millisecond, "set for a change outside the filter")

	// A change inside the filter sends the new ordered set.
	createTestItem(t, core, "t2", "Todo two", "todo")
	got, _ = recvWithin(t, ch, time.Second, "the set after a matching create")
	if !slices.Equal(got, []string{"t1", "t2"}) {
		t.Fatalf("set after create = %v, want [t1 t2]", got)
	}

	// Moving an item out of the filter shrinks the set.
	if err := core.Archive("t1"); err != nil {
		t.Fatal(err)
	}
	got, _ = recvWithin(t, ch, time.Second, "the set after an archive")
	if !slices.Equal(got, []string{"t2"}) {
		t.Fatalf("set after archive = %v, want [t2]", got)
	}
}

func TestItemIdsChangedInvalidFilterIsError(t *testing.T) {
	resolver, _ := setupTestResolver(t)
	_, err := resolver.Subscription().ItemIdsChanged(context.Background(), &model.ItemFilter{Search: stringPtr(`"abc`)})
	if err == nil || !strings.Contains(err.Error(), `"abc`) {
		t.Fatalf("error = %v, want one naming the search text", err)
	}
}

// TestItemIdsChangedBurstIsOneSet: files written inside one debounce window
// reach the subscriber as one watcher batch and so as one new set.
func TestItemIdsChangedBurstIsOneSet(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	if err := core.StartWatching(); err != nil {
		t.Fatalf("StartWatching() error = %v", err)
	}
	defer core.Unwatch()

	ch, err := resolver.Subscription().ItemIdsChanged(ctx, nil)
	if err != nil {
		t.Fatalf("ItemIdsChanged() error = %v", err)
	}
	if got, _ := recvWithin(t, ch, time.Second, "the initial set"); len(got) != 0 {
		t.Fatalf("initial set = %v, want empty", got)
	}

	const n = 30
	for i := range n {
		id := fmt.Sprintf("bu-%02d", i)
		file := filepath.Join(core.Root(), id+"--burst.md")
		body := fmt.Sprintf("---\n# %s\ntitle: Burst %d\nstatus: todo\ntype: task\n---\n", id, i)
		if err := os.WriteFile(file, []byte(body), 0644); err != nil {
			t.Fatal(err)
		}
	}

	got, _ := recvWithin(t, ch, 2*time.Second, "the set after the burst")
	if len(got) != n {
		t.Fatalf("set after burst has %d IDs, want %d (burst split into several batches?)", len(got), n)
	}
	noValueWithin(t, ch, 500*time.Millisecond, "second set for the same burst")
}

// TestItemCountsChanged: one subscription counts every filter, sends only when
// a number changes, and answers a filter it cannot count with null.
func TestItemCountsChanged(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	if err := core.StartWatching(); err != nil {
		t.Fatalf("StartWatching() error = %v", err)
	}
	defer core.Unwatch()

	createTestItem(t, core, "t1", "Zebra one", "todo")
	ready := true
	ch, err := resolver.Subscription().ItemCountsChanged(ctx, []*model.ItemFilter{
		{Status: []string{"todo"}},
		{Search: stringPtr("zebra")},
		{DescendantsOf: stringPtr("gone")},
		{Ready: &ready},
	})
	if err != nil {
		t.Fatalf("ItemCountsChanged() error = %v", err)
	}
	text := func(counts []*int) string {
		out := make([]string, len(counts))
		for i, n := range counts {
			if n == nil {
				out[i] = "-"
			} else {
				out[i] = strconv.Itoa(*n)
			}
		}
		return strings.Join(out, " ")
	}

	got, _ := recvWithin(t, ch, time.Second, "the first numbers")
	if text(got) != "1 1 - 1" {
		t.Fatalf("first numbers = %q, want %q", text(got), "1 1 - 1")
	}

	createTestItem(t, core, "d1", "Done one", "completed")
	noValueWithin(t, ch, 300*time.Millisecond, "numbers for a change no filter counts")

	createTestItem(t, core, "t2", "Zebra two", "todo")
	got, _ = recvWithin(t, ch, time.Second, "the numbers after a matching create")
	if text(got) != "2 2 - 2" {
		t.Fatalf("numbers after create = %q, want %q", text(got), "2 2 - 2")
	}
}

// TestItemCountsChangedTooManyFiltersIsError: the subscription takes one filter
// per view a project can hold, and says so above that.
func TestItemCountsChangedTooManyFiltersIsError(t *testing.T) {
	resolver, _ := setupTestResolver(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	filters := make([]*model.ItemFilter, views.MaxViews+1)
	for i := range filters {
		filters[i] = &model.ItemFilter{}
	}
	_, err := resolver.Subscription().ItemCountsChanged(ctx, filters)
	if err == nil || !strings.Contains(err.Error(), "exceed the limit of 200") {
		t.Fatalf("error = %v, want one naming the limit", err)
	}
	if _, err := resolver.Subscription().ItemCountsChanged(ctx, filters[:views.MaxViews]); err != nil {
		t.Fatalf("ItemCountsChanged(%d filters) error = %v", views.MaxViews, err)
	}
}
