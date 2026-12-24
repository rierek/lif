package itemgraph

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func readyResolver(t *testing.T, defaultStatus string) *CoreResolver {
	t.Helper()
	dir := filepath.Join(t.TempDir(), ".beans")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	cfg := config.Default()
	if defaultStatus != "" {
		cfg.Items.DefaultStatus = defaultStatus
	}
	c := itemcore.New(dir, cfg)
	if err := c.Load(); err != nil {
		t.Fatal(err)
	}
	return &CoreResolver{Core: c}
}

func readyIDs(t *testing.T, r *CoreResolver, filter *model.ItemFilter) []string {
	t.Helper()
	got, err := r.Items(context.Background(), filter)
	if err != nil {
		t.Fatal(err)
	}
	out := ids(got)
	slices.Sort(out)
	return out
}

func yes() *bool { b := true; return &b }

// `ready: true` is ApplyReadyFilter, the rule of `lif list --ready`, run by the server: a blocker on an ancestor, a done ancestor, a
// container type, the in-progress and draft statuses and the archive statuses all keep an item out. The web asks with this one field.
func TestReadyFilterIsTheRuleOfTheCLI(t *testing.T) {
	r := readyResolver(t, "")
	createItems(t, r,
		&item.Item{ID: "t-blocker", Title: "Blocker", Type: "task"},
		&item.Item{ID: "t-free", Title: "Free", Type: "task"},
		&item.Item{ID: "t-going", Title: "Going", Type: "task", Status: "in-progress"},
		&item.Item{ID: "t-draft", Title: "Draft", Type: "task", Status: "draft"},
		&item.Item{ID: "t-feat", Title: "Blocked feature", Type: "feature", BlockedBy: []string{"t-blocker"}},
		// Ready by its own fields, but its parent is blocked: the ancestor counts, as `isBlocked` reads it.
		&item.Item{ID: "t-kid", Title: "Kid of a blocked feature", Type: "task", Parent: "t-feat"},
		&item.Item{ID: "t-done", Title: "Done feature", Type: "feature", Status: "completed"},
		&item.Item{ID: "t-orphan", Title: "Kid of a done feature", Type: "task", Parent: "t-done"},
	)

	want := []string{"t-blocker", "t-free"}
	if got := readyIDs(t, r, &model.ItemFilter{Ready: yes()}); !slices.Equal(got, want) {
		t.Errorf("ready = %v, want %v", got, want)
	}

	// The same items the CLI lists: ApplyReadyFilter on a fresh filter.
	cli := &model.ItemFilter{}
	ApplyReadyFilter(cli, r.Core.Config())
	if got := readyIDs(t, r, cli); !slices.Equal(got, want) {
		t.Errorf("ApplyReadyFilter = %v, want %v", got, want)
	}

	t.Run("adds to the other fields and leaves the caller's filter as it was", func(t *testing.T) {
		f := &model.ItemFilter{Ready: yes(), ExcludeStatus: []string{"todo"}}
		if got := readyIDs(t, r, f); len(got) != 0 {
			t.Errorf("ready without todo = %v, want none", got)
		}
		if !slices.Equal(f.ExcludeStatus, []string{"todo"}) || f.IsBlocked != nil {
			t.Errorf("the caller's filter changed: %+v", f)
		}
	})
	t.Run("ready: false is no filter", func(t *testing.T) {
		no := false
		if got := readyIDs(t, r, &model.ItemFilter{Ready: &no}); len(got) != len(r.Core.All()) {
			t.Errorf("ready false = %v, want every item", got)
		}
	})
	t.Run("with isBlocked: true nothing can match", func(t *testing.T) {
		if got := readyIDs(t, r, &model.ItemFilter{Ready: yes(), IsBlocked: yes()}); len(got) != 0 {
			t.Errorf("ready and blocked = %v, want none", got)
		}
	})
}

// A store whose default status is draft: ready is still the CLI's list, todo in and draft out. The web used to take the default status
// for the only ready one, which turned this store around.
func TestReadyFilterWithADraftDefaultStatus(t *testing.T) {
	r := readyResolver(t, "draft")
	createItems(t, r,
		&item.Item{ID: "t-todo", Title: "Todo", Type: "task", Status: "todo"},
		&item.Item{ID: "t-draft", Title: "Draft", Type: "task", Status: "draft"},
		&item.Item{ID: "t-going", Title: "Going", Type: "task", Status: "in-progress"},
	)
	if got, want := readyIDs(t, r, &model.ItemFilter{Ready: yes()}), []string{"t-todo"}; !slices.Equal(got, want) {
		t.Errorf("ready = %v, want %v", got, want)
	}
}
