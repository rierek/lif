package itemcore

import (
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"github.com/rierek/lif/internal/search"
	"github.com/rierek/lif/pkg/item"
)

// heldBuild makes the next index builds of core wait: entered receives once a
// build has copied the items, release lets it go on.
func heldBuild(core *Core) (entered, release chan struct{}, builds *atomic.Int32) {
	entered, release, builds = make(chan struct{}, 8), make(chan struct{}), &atomic.Int32{}
	core.newSearchIndex = func() (*search.Index, error) {
		builds.Add(1)
		entered <- struct{}{}
		<-release
		return search.NewIndex()
	}
	return entered, release, builds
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
	entered, release, _ := heldBuild(core)
	built := make(chan error, 1)
	go func() { built <- core.BuildSearchIndex() }()
	<-entered

	within(t, "Get", func() {
		if _, err := core.Get("one1"); err != nil {
			t.Errorf("Get() error = %v", err)
		}
	})
	within(t, "Create", func() { createItem(t, core, "two2", "beta") })

	close(release)
	if err := <-built; err != nil {
		t.Fatalf("BuildSearchIndex() error = %v", err)
	}
}

func TestSearchBuild_TakesInWhatChangedMeanwhile(t *testing.T) {
	core, _ := setupTestCore(t)
	createItem(t, core, "edit1", "oldword")
	createItem(t, core, "gone1", "goneword")
	entered, release, builds := heldBuild(core)
	found := make(chan []string, 2)
	for range 2 {
		go func() {
			ids, err := core.Search("newword")
			if err != nil {
				t.Errorf("Search() error = %v", err)
			}
			got := []string{}
			for _, b := range ids {
				got = append(got, b.ID)
			}
			found <- got
		}()
	}
	<-entered

	changed, err := core.Get("edit1")
	if err != nil {
		t.Fatalf("Get() error = %v", err)
	}
	changed.Body = "newword"
	if err := core.Update(changed, nil); err != nil {
		t.Fatalf("Update() error = %v", err)
	}
	if err := core.Delete("gone1", nil); err != nil {
		t.Fatalf("Delete() error = %v", err)
	}
	createItem(t, core, "new1", "newword")
	close(release)

	for range 2 {
		if got := <-found; len(got) != 2 {
			t.Errorf("first search for the changed text = %v, want edit1 and new1", got)
		}
	}
	// The ranked hits come from the index alone: a stale document would show here.
	if got := hitIDs(t, core, "oldword"); len(got) != 0 {
		t.Errorf("search for the replaced text = %v, want none", got)
	}
	if n := builds.Load(); n != 1 {
		t.Errorf("%d builds, want 1", n)
	}
}

func TestSearchBuild_FailureIsReturnedAndTriedAgain(t *testing.T) {
	core, _ := setupTestCore(t)
	createItem(t, core, "one1", "alpha")
	broken := errors.New("no memory")
	core.newSearchIndex = func() (*search.Index, error) { return nil, broken }
	if _, err := core.Search("alpha"); !errors.Is(err, broken) {
		t.Fatalf("Search() error = %v, want %v", err, broken)
	}
	core.newSearchIndex = nil
	if got := hitIDs(t, core, "alpha"); len(got) != 1 {
		t.Fatalf("search after the failed build = %v, want one1", got)
	}
}

func TestSearchBuild_CloseDuringTheBuild(t *testing.T) {
	core, _ := setupTestCore(t)
	createItem(t, core, "one1", "alpha")
	entered, release, _ := heldBuild(core)
	built := make(chan error, 1)
	go func() { built <- core.BuildSearchIndex() }()
	<-entered

	within(t, "Close", func() {
		if err := core.Close(); err != nil {
			t.Errorf("Close() error = %v", err)
		}
	})
	close(release)
	if err := <-built; !errors.Is(err, errIndexClosed) {
		t.Fatalf("BuildSearchIndex() error = %v, want %v", err, errIndexClosed)
	}
	if core.searchIndex != nil {
		t.Fatal("the closed Core kept an index")
	}
}
