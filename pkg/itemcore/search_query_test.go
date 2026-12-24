package itemcore

import (
	"slices"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

func searchStore(t *testing.T) *Core {
	t.Helper()
	core, _ := setupTestCore(t)
	t.Cleanup(func() { core.Close() })
	for _, b := range []*item.Item{
		{ID: "a001", Slug: "login", Title: "Login page", Body: "user login with a token"},
		{ID: "a002", Slug: "redirect", Title: "Fix redirect", Body: "login loop, see a009 and a/b"},
		{ID: "a003", Slug: "user", Title: "User profile", Body: "the loggin form of the user"},
		{ID: "a009", Slug: "teams", Title: "Teams and rights", Body: "nothing here"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	return core
}

func searchIDs(t *testing.T, core *Core, query string) []string {
	t.Helper()
	found, err := core.Search(query)
	if err != nil {
		t.Errorf("Search(%q) error = %v", query, err)
	}
	ids := []string{}
	for _, b := range found {
		ids = append(ids, b.ID)
	}
	return ids
}

// The hits and their order for valid queries, as they were before half-typed
// input got its fallback.
func TestSearchKeepsValidQueries(t *testing.T) {
	core := searchStore(t)
	for query, want := range map[string][]string{
		"login":               {"a001", "a002"},
		"user login":          {"a001", "a003", "a002"},
		"+user +login":        {"a001"},
		"login -user":         {"a002"},
		`"user login"`:        {"a001"},
		"login~":              {"a001", "a002", "a003"},
		"log*":                {"a001", "a003", "a002"},
		"/log.*/":             {"a001", "a003", "a002"},
		"title:login":         {"a001"},
		"body:user slug:user": {"a003", "a001"},
		"login^2 teams":       {"a001", "a009", "a002"},
		"team":                {"a009"},
		"*":                   {"a002", "a003", "a001", "a009"},
	} {
		if got := searchIDs(t, core, query); !slices.Equal(got, want) {
			t.Errorf("%q: %q,", query, got)
		}
	}
}

func TestSearchTakesHalfTypedInputAsWords(t *testing.T) {
	core := searchStore(t)
	for query, want := range map[string][]string{
		`"user`:      {"a001", "a003"},
		"title:":     {},
		"login +":    {"a001", "a002"},
		`"fix login`: {"a002"},
		"login~3":    {},
		// No word: nothing, also where a title or ID would hold the text.
		"/": {}, "+": {}, `\`: {}, `"`: {},
	} {
		got := searchIDs(t, core, query)
		slices.Sort(got)
		if !slices.Equal(got, want) {
			t.Errorf("Search(%q) = %q, want %q", query, got, want)
		}
	}
}

// An ID comes first and once: a009 also occurs in the body of a002.
func TestSearchPutsTheIDFirst(t *testing.T) {
	core := searchStore(t)
	core.Config().Items.Prefix = "x-"
	core.Config().Items.ExtraPrefixes = nil
	if err := core.Create(&item.Item{ID: "x-b7", Title: "Zulu"}); err != nil {
		t.Fatal(err)
	}
	if err := core.Create(&item.Item{ID: "aaaa", Title: "b7 b7 x-b7", Body: "b7 x-b7"}); err != nil {
		t.Fatal(err)
	}
	for _, query := range []string{"b7", "x-b7", "B7", " X-b7 "} {
		if got := searchIDs(t, core, query); !slices.Equal(got, []string{"x-b7", "aaaa"}) {
			t.Errorf("Search(%q) = %q, want x-b7 first", query, got)
		}
	}
	if got := searchIDs(t, core, "a009"); !slices.Equal(got, []string{"a009", "a002"}) {
		t.Errorf("Search(a009) = %q", got)
	}
}

// The title substring rule sees the plain words of half-typed input.
func TestSearchHalfTypedFindsPartialWords(t *testing.T) {
	core := searchStore(t)
	want := searchIDs(t, core, "tea")
	for _, query := range []string{`"tea`, "tea:"} {
		if got := searchIDs(t, core, query); !slices.Equal(got, want) || len(got) != 1 {
			t.Errorf("Search(%q) = %q, want %q", query, got, want)
		}
	}
}
