package itemcore

import (
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/item"
)

func placesCore(t *testing.T) *Core {
	t.Helper()
	core, _ := setupTestCore(t)
	for _, b := range []*item.Item{
		{ID: "tit1", Slug: "zulu", Title: "Phonebook sync"},
		{ID: "bod1", Slug: "bod", Title: "Other", Body: "The phonebook is here. A user login page."},
		{ID: "log1", Slug: "log", Title: "Login page for the user"},
		{ID: "tag1", Slug: "tag", Title: "Tagged", Tags: []string{"gate-ux"}},
		{ID: "ext1", Slug: "ext", Title: "Extra", Extra: map[string]any{
			"reviewer": "Phonebook Team",
			"points":   42,
			"cost":     1e6,
			"at":       time.Date(2032, 5, 6, 7, 8, 9, 0, time.UTC),
			"hosts":    []map[string]any{{"host": "tomlbox"}}, // a TOML array of tables
			"due":      time.Date(2031, 3, 4, 0, 0, 0, 0, time.UTC),
			"refs":     []any{"alpha", map[string]any{"deepname": "buried-value"}},
		}},
		{ID: "slg1", Slug: "quasar", Title: "Named by file"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatalf("Create(%s) error = %v", b.ID, err)
		}
	}
	return core
}

func idsIn(t *testing.T, core *Core, query string, in SearchFields) []string {
	t.Helper()
	found, err := core.SearchIn(query, in)
	if err != nil {
		t.Fatalf("SearchIn(%q, %b) error = %v", query, in, err)
	}
	ids := []string{}
	for _, b := range found {
		ids = append(ids, b.ID)
	}
	slices.Sort(ids)
	return ids
}

func TestSearchIn(t *testing.T) {
	core := placesCore(t)
	const all = SearchTitle | SearchBody | SearchMeta
	for _, tc := range []struct {
		query string
		in    SearchFields
		want  []string
	}{
		{"phonebook", SearchTitle, []string{"tit1"}},
		{"phonebook", SearchBody, []string{"bod1"}},
		{"phonebook", SearchMeta, []string{"ext1"}},
		{"phonebook", SearchTitle | SearchMeta, []string{"ext1", "tit1"}},
		{"phonebook", SearchBody | SearchMeta, []string{"bod1", "ext1"}},
		{"phonebook", all, []string{"bod1", "ext1", "tit1"}},
		// Half words: title and ID, tags and extra values; not the body.
		{"phoneb", SearchTitle, []string{"tit1"}},
		{"phoneb", SearchBody, []string{}},
		{"og1", SearchTitle, []string{"log1"}},
		{"gate", SearchMeta, []string{"tag1"}},
		{"gate", SearchTitle | SearchBody, []string{}},
		{"gat", SearchMeta, []string{"tag1"}},
		{"g*ux", SearchMeta, []string{"tag1"}},
		{"1000000", SearchMeta, []string{"ext1"}},
		{"2031-03-04", SearchMeta, []string{"ext1"}},
		{"06t07", SearchMeta, []string{"ext1"}},
		{"tomlbox", SearchMeta, []string{"ext1"}},
		{"+host +tomlbox", SearchMeta, []string{"ext1"}},
		// A required stop word asks for nothing, alone or quoted.
		{"+the +phonebook", SearchTitle | SearchBody | SearchMeta, []string{"bod1", "ext1", "tit1"}},
		{`+"the" +phonebook`, SearchTitle | SearchBody | SearchMeta, []string{"bod1", "ext1", "tit1"}},
		{"+phonebook -the", SearchTitle | SearchMeta, []string{"ext1", "tit1"}},
		// An excluded word counts in every picked place, tags and extras too.
		{"phonebook -team", SearchTitle | SearchMeta, []string{"tit1"}},
		{"-ux", SearchMeta, []string{"bod1", "ext1", "log1", "slg1", "tit1"}},
		{"quasar", SearchTitle, []string{"slg1"}},
		// Numbers, lists, nested values and their names.
		{"42", SearchMeta, []string{"ext1"}},
		{"alpha", SearchMeta, []string{"ext1"}},
		{"buried", SearchMeta, []string{"ext1"}},
		{"deepname", SearchMeta, []string{"ext1"}},
		{"reviewer", SearchMeta, []string{"ext1"}},
		// Several words, phrases, excluded words.
		{"phonebook login", SearchTitle, []string{"log1", "tit1"}},
		{"+phonebook +login", SearchBody, []string{"bod1"}},
		{`"login page"`, SearchTitle, []string{"log1"}},
		{`"login page"`, SearchBody, []string{"bod1"}},
		{`"login page"`, SearchMeta, []string{}},
		{"login -phonebook", SearchTitle | SearchBody | SearchMeta, []string{"log1"}},
		{"login -user", SearchTitle, []string{}},
		{"+page -phonebook", SearchTitle, []string{"log1"}},
		// A part that names its field keeps it.
		{"title:login", SearchMeta, []string{"log1"}},
		{"+title:login +gate", SearchMeta, []string{}},
		{"body:phonebook", SearchTitle, []string{"bod1"}},
		{"meta:gate", SearchTitle, []string{"tag1"}},
		// Text that is no valid query: every word, each in a picked place.
		{`"phonebook`, SearchTitle, []string{"tit1"}},
		{`phonebook/ team:`, SearchMeta, []string{"ext1"}},
		{`phonebook/ sync:`, SearchMeta, []string{}},
		{`the user/`, SearchBody, []string{"bod1"}},
		{`the/`, SearchMeta, []string{}},
		{"/", SearchMeta, []string{}},
		{"title:", SearchMeta, []string{}},
	} {
		if got := idsIn(t, core, tc.query, tc.in); !slices.Equal(got, tc.want) {
			t.Errorf("SearchIn(%q, %b) = %v, want %v", tc.query, tc.in, got, tc.want)
		}
	}
}

// Title and body named are the default: ranked as one text, not field by field.
func TestSearchIn_TitleAndBodyRankLikeSearch(t *testing.T) {
	core, _ := setupTestCore(t)
	add := func(id, title, body string) {
		t.Helper()
		if err := core.Create(&item.Item{ID: id, Slug: id, Title: title, Body: body}); err != nil {
			t.Fatalf("Create(%s) error = %v", id, err)
		}
	}
	add("aaa1", "zebra", strings.Repeat("filler ", 200))
	add("bbb1", "one two three four five six seven eight nine ten", "zebra "+strings.Repeat("word ", 20))
	for i := range 20 {
		add(fmt.Sprintf("fil%d", i), "one two three four five six seven eight nine ten", "short")
	}
	order := func(in SearchFields) []string {
		t.Helper()
		found, err := core.SearchIn("zebra", in)
		if err != nil {
			t.Fatal(err)
		}
		ids := make([]string, len(found))
		for i, b := range found {
			ids[i] = b.ID
		}
		return ids
	}
	if got, want := order(SearchTitle|SearchBody), order(0); !slices.Equal(got, want) {
		t.Errorf("SearchIn(title, body) = %v, want %v", got, want)
	}
}

// Search, and SearchIn with title and body named, keep hits and order; what is
// only in tags and extra fields stays out.
func TestSearchIn_DefaultPlaces(t *testing.T) {
	core := placesCore(t)
	for _, query := range []string{"phonebook", "phoneb", "login -user", `"login page"`, "the user/", "gate", "42", "buried"} {
		plain, err := core.Search(query)
		if err != nil {
			t.Fatalf("Search(%q) error = %v", query, err)
		}
		named, err := core.SearchIn(query, SearchTitle|SearchBody)
		if err != nil {
			t.Fatalf("SearchIn(%q) error = %v", query, err)
		}
		if !slices.EqualFunc(plain, named, func(a, b *item.Item) bool { return a.ID == b.ID }) {
			t.Errorf("%q: Search and SearchIn(title, body) differ", query)
		}
	}
	for _, query := range []string{"gate", "42", "buried", "reviewer"} {
		if got := idsIn(t, core, query, 0); len(got) != 0 {
			t.Errorf("Search(%q) = %v, want nothing", query, got)
		}
	}
	// One word: title and body together are both.
	both := append(idsIn(t, core, "phonebook", SearchTitle), idsIn(t, core, "phonebook", SearchBody)...)
	slices.Sort(both)
	if got := idsIn(t, core, "phonebook", 0); !slices.Equal(got, both) {
		t.Errorf("both = %v, want %v", got, both)
	}
}

func TestSearchIn_FollowsChangeAndDelete(t *testing.T) {
	core := placesCore(t)
	idsIn(t, core, "gate", SearchMeta) // builds the index

	b, err := core.Get("tag1")
	if err != nil {
		t.Fatal(err)
	}
	b.Tags = nil
	b.Extra = map[string]any{"owner": "nebula"}
	if err := core.Update(b, nil); err != nil {
		t.Fatalf("Update() error = %v", err)
	}
	if got := idsIn(t, core, "gate", SearchMeta); len(got) != 0 {
		t.Errorf("removed tag still found: %v", got)
	}
	// Name and value are two texts: only the index, not the substring rule, has both.
	if got := idsIn(t, core, "+owner +nebula", SearchMeta); !slices.Equal(got, []string{"tag1"}) {
		t.Errorf("new extra value: %v", got)
	}
	if err := core.Delete("tag1", nil); err != nil {
		t.Fatalf("Delete() error = %v", err)
	}
	if got := idsIn(t, core, "nebula", SearchMeta); len(got) != 0 {
		t.Errorf("deleted item still found: %v", got)
	}
}
