package graph

import (
	"context"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func TestQueryTheme(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()

	got, err := resolver.Query().Theme(ctx)
	if err != nil {
		t.Fatalf("Theme() error = %v", err)
	}
	if got != "mocha" {
		t.Errorf("Theme() = %q, want %q while display.theme is unset", got, "mocha")
	}

	core.Config().Display.Theme = "frappe"
	got, err = resolver.Query().Theme(ctx)
	if err != nil {
		t.Fatalf("Theme() error = %v", err)
	}
	if got != "frappe" {
		t.Errorf("Theme() = %q, want %q from display.theme", got, "frappe")
	}
}

// The web UI keeps what stands after the prefix when it shortens an ID.
func TestQueryIDPrefixes(t *testing.T) {
	resolver, core := setupTestResolver(t)
	core.Config().Items.Prefix = ""
	core.Config().Items.ExtraPrefixes = []string{"kit-"}
	got, err := resolver.Query().IDPrefixes(context.Background())
	if err != nil || !slices.Equal(got, []string{"kit-"}) {
		t.Fatalf("IDPrefixes() = %v, %v, want [kit-]", got, err)
	}
}

// The web UI takes its status, type and priority lists and their colours from
// these queries: config order, custom entries appended, colours normalised.
func TestQueryConfigValues(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	cfg := core.Config()
	cfg.Statuses = []config.StatusOverride{
		{Name: "todo", Color: "#AABBCC"},
		{Name: "to-review", Color: "Sky"},
		{Name: "odd", Color: "nope"},
	}
	cfg.Types = []config.TypeOverride{{Name: "bug", Color: "purple"}}
	cfg.Priorities = []config.PriorityOverride{{Name: "urgent", Color: "#F00"}}

	flat := func(vals []*model.ConfigValue, err error) []string {
		t.Helper()
		if err != nil {
			t.Fatalf("query error = %v", err)
		}
		out := make([]string, len(vals))
		for i, v := range vals {
			out[i] = v.Name + ":" + v.Color
		}
		return out
	}

	tests := []struct {
		name string
		got  []string
		want []string
	}{
		{"statuses", flat(resolver.Query().Statuses(ctx)), []string{
			"in-progress:peach", "todo:#aabbcc", "draft:overlay2", "completed:overlay1",
			"scrapped:surface2", "to-review:sky", "odd:",
		}},
		{"types", flat(resolver.Query().Types(ctx)), []string{
			"milestone:mauve", "epic:blue", "feature:sapphire", "bug:mauve", "task:",
		}},
		{"priorities", flat(resolver.Query().Priorities(ctx)), []string{
			"critical:red", "high:yellow", "normal:", "low:overlay0", "deferred:overlay0", "urgent:#f00",
		}},
	}
	for _, tt := range tests {
		if !slices.Equal(tt.got, tt.want) {
			t.Errorf("%s = %v, want %v", tt.name, tt.got, tt.want)
		}
	}
}

// loadFixtureResolver builds a resolver over a config loaded from a real
// .lif.yml body, so the test goes through the same parser as lif-serve.
func loadFixtureResolver(t *testing.T, yml string) (*Resolver, *config.Config) {
	t.Helper()
	dir := t.TempDir()
	itemsDir := filepath.Join(dir, ".beans")
	if err := os.MkdirAll(itemsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, config.ConfigFileName)
	if err := os.WriteFile(path, []byte(yml), 0o644); err != nil {
		t.Fatal(err)
	}
	cfg, err := config.Load(path)
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	core := itemcore.New(itemsDir, cfg)
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}
	return &Resolver{CoreResolver: &itemgraph.CoreResolver{Core: core}}, cfg
}

func valueNames(vals []*model.ConfigValue) []string {
	out := make([]string, len(vals))
	for i, v := range vals {
		out[i] = v.Name
	}
	return out
}

const workflowFixture = `beans:
  prefix: x-
  default_status: draft
  default_type: story
  default_priority: high
types_exclusive: true
types:
  - name: epic
    rank: 1
    emphasis: true
    short: E
    description: A container
  - name: story
    rank: 2
    roadmap: false
    parents: [epic]
  - name: chore
    rank: 4
    parents: []
statuses:
  - name: todo
    short: T
    description: Waiting for a hand
  - name: shipped
    color: green
    archive: true
    short: S
priorities:
  - name: urgent
    color: red
    symbol: "!!"
`

// closedBy names the status each close mutation sets, and no other.
func TestStatusesSayWhichCloseSetsThem(t *testing.T) {
	resolver, _ := setupTestResolver(t)
	statuses, err := resolver.Query().Statuses(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]model.CloseVerb{}
	for _, s := range statuses {
		if s.ClosedBy != nil {
			got[s.Name] = *s.ClosedBy
		}
	}
	want := map[string]model.CloseVerb{itemgraph.StatusCompleted: model.CloseVerbComplete, itemgraph.StatusScrapped: model.CloseVerbScrap}
	if !maps.Equal(got, want) {
		t.Errorf("closedBy = %v, want %v", got, want)
	}
}

// childTypes lists what may hang under a type, by the rule that accepts or
// refuses a parent: the parents list of a type, else the lower ranks.
func TestTypesCarryTheirChildTypes(t *testing.T) {
	resolver, cfg := loadFixtureResolver(t, workflowFixture)
	types, err := resolver.Query().Types(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, parent := range types {
		want := []string{}
		for _, child := range cfg.TypeList() {
			if itemcore.IsValidParent(cfg, child.Name, parent.Name) {
				want = append(want, child.Name)
			}
		}
		if parent.ChildTypes == nil || !slices.Equal(parent.ChildTypes, want) {
			t.Errorf("%s childTypes = %#v, want %v", parent.Name, parent.ChildTypes, want)
		}
	}
	got := map[string][]string{}
	for _, ty := range types {
		got[ty.Name] = ty.ChildTypes
	}
	// story holds no chore: chore names no parent in the file.
	if !slices.Equal(got["epic"], []string{"story"}) || len(got["story"]) != 0 || len(got["chore"]) != 0 {
		t.Errorf("childTypes = %v", got)
	}
}

// The API carries the fields a view needs to follow the project file, equal
// to what pkg/config itself reports for every entry, in config order.
func TestConfigValuesMatchProjectFile(t *testing.T) {
	resolver, cfg := loadFixtureResolver(t, workflowFixture)
	ctx := context.Background()

	statuses, err := resolver.Query().Statuses(ctx)
	if err != nil {
		t.Fatal(err)
	}
	wantStatuses := cfg.StatusList()
	if len(statuses) != len(wantStatuses) {
		t.Fatalf("statuses = %v, want %d entries", valueNames(statuses), len(wantStatuses))
	}
	for i, s := range statuses {
		w := wantStatuses[i]
		if s.Name != w.Name || s.Archive == nil || *s.Archive != w.Archive || s.Short == nil || *s.Short != cfg.ShortOfStatus(w.Name) {
			t.Errorf("status[%d] = %+v, want name %s archive %v short %s", i, s, w.Name, w.Archive, cfg.ShortOfStatus(w.Name))
		}
		if s.Description == nil || *s.Description != w.Description {
			t.Errorf("status %s description = %v, want %q", s.Name, s.Description, w.Description)
		}
		if s.Rank != nil || s.AllowedParents != nil || s.Emphasis != nil || s.Roadmap != nil || s.Symbol != nil {
			t.Errorf("status %s carries type-only fields: %+v", s.Name, s)
		}
		// By name, not by position: a project can put another status first.
		if s.Started != (s.Name == "in-progress") {
			t.Errorf("status %s started = %v", s.Name, s.Started)
		}
	}
	otherTypes, err := resolver.Query().Types(ctx)
	if err != nil {
		t.Fatal(err)
	}
	otherPriorities, err := resolver.Query().Priorities(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, v := range slices.Concat(otherTypes, otherPriorities) {
		if v.Started {
			t.Errorf("%s started = true, want false outside statuses", v.Name)
		}
	}
	byName := map[string]*model.ConfigValue{}
	for _, s := range statuses {
		byName[s.Name] = s
	}
	if v := byName["shipped"]; v == nil || !*v.Archive || *v.Short != "S" || v.Color != "green" {
		t.Errorf("shipped = %+v, want archive, short S, green", v)
	}
	if v := byName["todo"]; v == nil || *v.Short != "T" || *v.Description != "Waiting for a hand" {
		t.Errorf("todo = %+v, want short T and the description from the file", v)
	}

	types, err := resolver.Query().Types(ctx)
	if err != nil {
		t.Fatal(err)
	}
	wantTypes := cfg.TypeList()
	if !slices.Equal(valueNames(types), []string{"epic", "story", "chore"}) || len(types) != len(wantTypes) {
		t.Fatalf("types = %v, want the exclusive file list", valueNames(types))
	}
	for i, ty := range types {
		w := wantTypes[i]
		if ty.Name != w.Name || *ty.Rank != w.Rank || *ty.Emphasis != w.Emphasis ||
			*ty.Short != cfg.ShortOf(w.Name) || *ty.Roadmap != cfg.IsRoadmapType(w.Name) ||
			!slices.Equal(ty.AllowedParents, w.Parents) || (ty.AllowedParents == nil) != (w.Parents == nil) {
			t.Errorf("type[%d] = %+v, want %+v", i, ty, w)
		}
		if ty.Archive != nil || ty.Symbol != nil {
			t.Errorf("type %s carries a status or priority field: %+v", ty.Name, ty)
		}
		if ty.Description == nil || *ty.Description != w.Description {
			t.Errorf("type %s description = %v, want %q", ty.Name, ty.Description, w.Description)
		}
	}
	// Absent parents (rank rule decides) differ from an empty list (top level).
	if types[0].AllowedParents != nil {
		t.Errorf("epic allowedParents = %v, want null", types[0].AllowedParents)
	}
	if got := types[1].AllowedParents; !slices.Equal(got, []string{"epic"}) {
		t.Errorf("story allowedParents = %v, want [epic]", got)
	}
	if got := types[2].AllowedParents; got == nil || len(got) != 0 {
		t.Errorf("chore allowedParents = %#v, want empty non-null list", got)
	}
	if *types[1].Roadmap || !*types[0].Roadmap {
		t.Errorf("roadmap = epic %v, story %v; want true, false", *types[0].Roadmap, *types[1].Roadmap)
	}
	if *types[0].Short != "E" || *types[1].Short != "S" {
		t.Errorf("short = %s, %s; want E (file), S (first letter)", *types[0].Short, *types[1].Short)
	}

	if *types[0].Description != "A container" {
		t.Errorf("epic description = %q, want the one from the file", *types[0].Description)
	}

	priorities, err := resolver.Query().Priorities(ctx)
	if err != nil {
		t.Fatal(err)
	}
	wantPriorities := cfg.PriorityList()
	if len(priorities) != len(wantPriorities) {
		t.Fatalf("priorities = %v, want %d entries", valueNames(priorities), len(wantPriorities))
	}
	for i, p := range priorities {
		w := wantPriorities[i]
		if p.Name != w.Name || p.Symbol == nil || *p.Symbol != w.Symbol {
			t.Errorf("priority[%d] = %+v, want name %s symbol %q", i, p, w.Name, w.Symbol)
		}
		if p.Description != nil || p.Short != nil || p.Archive != nil || p.Rank != nil {
			t.Errorf("priority %s carries a status or type field: %+v", p.Name, p)
		}
	}
	if last := priorities[len(priorities)-1]; last.Name != "urgent" || *last.Symbol != "!!" {
		t.Errorf("last priority = %+v, want urgent with the file symbol", last)
	}
	if *priorities[0].Symbol != "\u203c" {
		t.Errorf("critical symbol = %q, want the built-in one", *priorities[0].Symbol)
	}

	defaults, err := resolver.Query().CreateDefaults(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if *defaults != (model.CreateDefaults{Status: "draft", Type: "story", Priority: "high"}) {
		t.Errorf("createDefaults = %+v, want draft, story, high from the file", *defaults)
	}
}

// Without default_priority the form falls back to what the server gives an
// item created without one.
func TestCreateDefaultsFallBack(t *testing.T) {
	resolver, _ := setupTestResolver(t)
	got, err := resolver.Query().CreateDefaults(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if *got != (model.CreateDefaults{Status: "todo", Type: "task", Priority: "normal"}) {
		t.Errorf("createDefaults = %+v, want todo, task, normal", *got)
	}
}

// A default_priority the list lacks is not what an item without a priority
// counts as: createDefaults answers with the sorter's resolved priority, the
// one rule the client filter and order read.
func TestCreateDefaultsPriorityIsTheSorters(t *testing.T) {
	resolver, _ := loadFixtureResolver(t, "beans:\n  prefix: x-\n  default_priority: nonesuch\n")
	got, err := resolver.Query().CreateDefaults(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got.Priority != "normal" {
		t.Errorf("createDefaults.priority = %q, want normal: the sorter's fallback for an unlisted default_priority", got.Priority)
	}
}

// Editing the project file changes the answer after a reload: types are
// renamed, added, removed and reordered (types_exclusive); statuses and
// priorities are appended, and a built-in priority is overridden.
func TestConfigValuesFollowFileChanges(t *testing.T) {
	ctx := context.Background()
	before, _ := loadFixtureResolver(t, workflowFixture)
	after, _ := loadFixtureResolver(t, `beans:
  prefix: x-
types_exclusive: true
types:
  - name: story
    rank: 2
  - name: initiative
    rank: 1
  - name: chore
    rank: 4
statuses:
  - name: reviewing
    short: R
priorities:
  - name: high
    symbol: "!!"
  - name: blocker
    color: red
`)
	typesBefore, _ := before.Query().Types(ctx)
	typesAfter, _ := after.Query().Types(ctx)
	if got := valueNames(typesBefore); !slices.Equal(got, []string{"epic", "story", "chore"}) {
		t.Fatalf("before types = %v", got)
	}
	// epic removed, initiative added, story moved ahead of it.
	if got := valueNames(typesAfter); !slices.Equal(got, []string{"story", "initiative", "chore"}) {
		t.Errorf("after types = %v, want [story initiative chore]", got)
	}
	statusesBefore, _ := before.Query().Statuses(ctx)
	statusesAfter, _ := after.Query().Statuses(ctx)
	got := valueNames(statusesAfter)
	if got[len(got)-1] != "reviewing" || slices.Contains(valueNames(statusesBefore), "reviewing") {
		t.Errorf("statuses after = %v, want reviewing appended and absent before", got)
	}
	prioritiesBefore, _ := before.Query().Priorities(ctx)
	prioritiesAfter, _ := after.Query().Priorities(ctx)
	if p := valueNames(prioritiesAfter); p[len(p)-1] != "blocker" || slices.Contains(p, "urgent") || !slices.Contains(valueNames(prioritiesBefore), "urgent") {
		t.Errorf("priorities before %v after %v, want blocker appended, urgent gone", valueNames(prioritiesBefore), p)
	}
	symbolOf := func(vals []*model.ConfigValue, name string) string {
		for _, v := range vals {
			if v.Name == name {
				return *v.Symbol
			}
		}
		return "<missing>"
	}
	if b, a := symbolOf(prioritiesBefore, "high"), symbolOf(prioritiesAfter, "high"); b != "!" || a != "!!" {
		t.Errorf("high symbol before %q after %q, want ! then !!", b, a)
	}
	if !slices.Contains(valueNames(statusesBefore), "shipped") || slices.Contains(got, "shipped") {
		t.Errorf("shipped should be added by the file before and gone after; before %v after %v",
			valueNames(statusesBefore), got)
	}
}
