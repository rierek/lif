package itemcore

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/rierek/lif/internal/search"
	"github.com/rierek/lif/pkg/item"
)

// heldBuild makes every round of an index build of core wait before it indexes:
// rounds gets the copies of the round, a send on step or closing it lets it go.
func heldBuild(core *Core) (rounds chan []*item.Item, step chan struct{}) {
	rounds, step = make(chan []*item.Item, 8), make(chan struct{})
	core.syncIndex = func(idx *search.Index, items []*item.Item) error {
		rounds <- items
		<-step
		return idx.Sync(items)
	}
	return rounds, step
}

// nextRound waits for the next round of a held build.
func nextRound(t *testing.T, rounds chan []*item.Item) (items []*item.Item) {
	t.Helper()
	within(t, "the next round", func() { items = <-rounds })
	return items
}

// within fails the test when f does not return: a call that waits for the build.
func within(t *testing.T, what string, f func()) {
	t.Helper()
	done := make(chan struct{})
	go func() {
		defer close(done)
		f()
	}()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatalf("%s waits for the index build", what)
	}
}

func createItem(t *testing.T, core *Core, id, body string) {
	t.Helper()
	if err := core.Create(&item.Item{ID: id, Slug: id, Title: id, Body: body}); err != nil {
		t.Fatalf("Create(%s) error = %v", id, err)
	}
}

func hitIDs(t *testing.T, core *Core, query string) []string {
	t.Helper()
	found, err := core.Search(query)
	if err != nil {
		t.Fatalf("Search(%q) error = %v", query, err)
	}
	ids := []string{}
	for _, b := range found {
		ids = append(ids, b.ID)
	}
	return ids
}

func TestSearchBuild_ReadsAndWritesDoNotWait(t *testing.T) {
	core, _ := setupTestCore(t)
	createItem(t, core, "one1", "alpha")
	if core.searchIndex != nil || core.indexBuild != nil {
		t.Fatal("an index without a search")
	}
	rounds, step := heldBuild(core)
	built := make(chan error, 1)
	go func() { built <- core.BuildSearchIndex() }()
	nextRound(t, rounds) // held where the build indexes, the slow part

	within(t, "Get", func() {
		if _, err := core.Get("one1"); err != nil {
			t.Errorf("Get() error = %v", err)
		}
	})
	within(t, "Create", func() { createItem(t, core, "two2", "beta") })

	close(step)
	if err := <-built; err != nil {
		t.Fatalf("BuildSearchIndex() error = %v", err)
	}
}

func TestSearchBuild_TakesInWhatChangedMeanwhile(t *testing.T) {
	core, _ := setupTestCore(t)
	createItem(t, core, "edit1", "oldword")
	createItem(t, core, "gone1", "goneword")
	rounds, step := heldBuild(core)
	found := make(chan []string, 2)
	for range 2 {
		go func() {
			items, err := core.Search("newword")
			if err != nil {
				t.Errorf("Search() error = %v", err)
			}
			got := []string{}
			for _, b := range items {
				got = append(got, b.ID)
			}
			found <- got
		}()
	}
	nextRound(t, rounds)

	changed, err := core.Get("edit1")
	if err != nil {
		t.Fatalf("Get() error = %v", err)
	}
	changed.Body = "newword"
	if err := core.Update(changed, nil); err != nil {
		t.Fatalf("Update() error = %v", err)
	}
	step <- struct{}{}

	// The second round takes the change in beside the lock.
	second := nextRound(t, rounds)
	if !slices.ContainsFunc(second, func(b *item.Item) bool { return b.ID == "edit1" && b.Body == "newword" }) {
		t.Error("the second round does not index the change")
	}
	// What changes during it is left for the publish under the lock.
	if err := core.Delete("gone1", nil); err != nil {
		t.Fatalf("Delete() error = %v", err)
	}
	createItem(t, core, "new1", "newword")
	close(step)

	for range 2 {
		if got := <-found; len(got) != 2 {
			t.Errorf("first search for the changed text = %v, want edit1 and new1", got)
		}
	}
	// The ranked hits come from the index alone: a stale document would show here.
	for _, query := range []string{"oldword", "goneword"} {
		if got := hitIDs(t, core, query); len(got) != 0 {
			t.Errorf("search for %q = %v, want none", query, got)
		}
	}
	if n := len(rounds); n != 0 {
		t.Errorf("%d rounds too many: two searches share one build", n)
	}
}

func TestSearchBuild_IndexesCopies(t *testing.T) {
	core, _ := setupTestCore(t)
	if err := core.Create(&item.Item{ID: "one1", Slug: "one1", Title: "one1", Status: "completed"}); err != nil {
		t.Fatalf("Create() error = %v", err)
	}
	rounds, step := heldBuild(core)
	built := make(chan error, 1)
	go func() { built <- core.BuildSearchIndex() }()
	items := nextRound(t, rounds)
	path := items[0].Path

	// An archive move writes the path of the stored item in place.
	if err := core.Archive("one1", nil); err != nil {
		t.Fatalf("Archive() error = %v", err)
	}
	if items[0].Path != path {
		t.Errorf("the build reads the item of the store: path %q became %q", path, items[0].Path)
	}

	close(step)
	if err := <-built; err != nil {
		t.Fatalf("BuildSearchIndex() error = %v", err)
	}
}

func TestSearchBuild_FailureIsReturnedAndTriedAgain(t *testing.T) {
	broken := errors.New("no memory")
	for name, fail := range map[string]func(*search.Index, []*item.Item) error{
		"error": func(*search.Index, []*item.Item) error { return broken },
		"panic": func(*search.Index, []*item.Item) error { panic(broken) },
	} {
		t.Run(name, func(t *testing.T) {
			core, _ := setupTestCore(t)
			createItem(t, core, "one1", "alpha")
			core.syncIndex = fail
			if _, err := core.Search("alpha"); err == nil || !strings.Contains(err.Error(), "no memory") {
				t.Fatalf("Search() error = %v, want the failure of the build", err)
			}
			core.syncIndex = nil
			within(t, "the next search", func() {
				if got := hitIDs(t, core, "alpha"); len(got) != 1 {
					t.Errorf("search after the failed build = %v, want one1", got)
				}
			})
		})
	}
}

func TestSearchBuild_CloseDuringTheBuild(t *testing.T) {
	core, _ := setupTestCore(t)
	createItem(t, core, "one1", "alpha")
	rounds, step := heldBuild(core)
	built := make(chan error, 1)
	go func() { built <- core.BuildSearchIndex() }()
	nextRound(t, rounds)

	within(t, "Close", func() {
		if err := core.Close(); err != nil {
			t.Errorf("Close() error = %v", err)
		}
	})
	close(step)
	if err := <-built; !errors.Is(err, errIndexClosed) {
		t.Fatalf("BuildSearchIndex() error = %v, want %v", err, errIndexClosed)
	}
	if core.searchIndex != nil {
		t.Fatal("the closed Core kept an index")
	}
}
