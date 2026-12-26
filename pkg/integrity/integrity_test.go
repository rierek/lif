package integrity

import (
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
)

func TestUnknownTypesReportsOnlyWhatTheConfigDoesNotCover(t *testing.T) {
	cfg := &config.Config{Types: []config.TypeOverride{{Name: "spike"}}}
	var r Report
	r.unknownTypes(cfg, []*item.Item{
		{ID: "a1", Type: "task"},
		{ID: "a2", Type: "chore"},
		{ID: "a3", Type: "spike"},
		{ID: "a4", Type: ""},
	})
	if len(r.Findings) != 1 || r.Findings[0].ItemIDs[0] != "a2" {
		t.Errorf("findings = %+v, want only a2", r.Findings)
	}
}

func TestItemFieldsFlagsHandEditedFields(t *testing.T) {
	var r Report
	r.itemFields(&config.Config{}, []*item.Item{
		{ID: "m1", Type: "milestone", Status: "todo"},
		{ID: "ok", Type: "task", Status: "todo", Priority: "normal", Parent: "m1", Tags: []string{"fine"}},
		{ID: "rank", Type: "milestone", Status: "todo", Parent: "ok"},
		{ID: "st", Type: "task", Status: "bogus"},
		{ID: "pr", Type: "task", Status: "todo", Priority: "urgentest"},
		{ID: "tg", Type: "task", Status: "todo", Tags: []string{"Bad Tag!"}},
	})
	var got []Rule
	for _, f := range r.Findings {
		got = append(got, f.Rule)
	}
	if want := []Rule{InvalidParent, UnknownStatus, UnknownPriority, InvalidTag}; !slices.Equal(got, want) {
		t.Errorf("rules = %v, want %v", got, want)
	}
}

// The link check names a parent loop once; its links of the wrong rank add nothing.
func TestItemFieldsLeavesAParentLoopToTheLinkCheck(t *testing.T) {
	var r Report
	r.itemFields(&config.Config{}, []*item.Item{
		{ID: "own", Type: "task", Status: "todo", Parent: "own"},
		{ID: "e1", Type: "epic", Status: "todo", Parent: "e2"},
		{ID: "e2", Type: "epic", Status: "todo", Parent: "e1"},
		{ID: "below", Type: "milestone", Status: "todo", Parent: "e1"},
	})
	if len(r.Findings) != 1 || r.Findings[0].ItemIDs[0] != "below" {
		t.Errorf("findings = %+v, want only the item below the loop", r.Findings)
	}
}

func TestParentViolationsAndParentlessPolicy(t *testing.T) {
	epics := []string{"epic"}
	cfg := &config.Config{Types: []config.TypeOverride{{Name: "feature", Parents: &epics}}}
	items := []*item.Item{
		{ID: "m1", Type: "milestone", Status: "todo"},
		{ID: "e1", Type: "epic", Status: "todo", Parent: "m1"},
		{ID: "ok", Type: "feature", Status: "todo", Priority: "normal", Parent: "e1"},
		{ID: "bad", Type: "feature", Status: "todo", Priority: "normal", Parent: "m1"},
		{ID: "top", Type: "feature", Status: "todo", Priority: "normal"},
	}
	var r Report
	r.itemFields(cfg, items)
	if len(r.Findings) != 1 || !strings.Contains(r.Findings[0].Text, "bad (feature)") || !slices.Equal(r.Findings[0].ItemIDs, []string{"bad", "m1"}) {
		t.Fatalf("findings = %+v, want one naming bad under m1", r.Findings)
	}
	r = Report{}
	r.parentless(cfg, items)
	if len(r.Findings) != 1 || r.Findings[0].ItemIDs[0] != "top" || !r.Findings[0].Warning {
		t.Fatalf("findings = %+v, want one warning for top", r.Findings)
	}
}

func TestDuplicateIDs(t *testing.T) {
	var r Report
	r.duplicateIDs(map[string][]string{"ab12": {"ab12--b.md", "ab12--a.md"}})
	want := "ID ab12 is carried by 2 files: ab12--a.md, ab12--b.md (give all but one a new ID with lif rename)"
	if len(r.Findings) != 1 || r.Findings[0].Text != want {
		t.Fatalf("findings = %+v, want %q", r.Findings, want)
	}
}

// beans-533z: a file renamed by hand answers to the ID in its new name. check
// names both IDs and the file, and the links that now dangle.
func TestFileIDsNamesBothIDsTheFileAndDanglingLinks(t *testing.T) {
	var r Report
	r.fileIDs([]*item.Item{
		{ID: "ex-new1", Path: "ex-new1--docs.md", RecordedID: "ex-old1"},
		{ID: "ex-ok01", Path: "ex-ok01--fine.md", RecordedID: "ex-ok01"},
		{ID: "ex-nore", Path: "ex-nore--none.md"},
		{ID: "ex-ref1", Path: "ex-ref1--ship.md", RecordedID: "ex-ref1", Parent: "ex-old1", BlockedBy: []string{"ex-old1"}},
		{ID: "ex-ref2", Path: "ex-ref2--hold.md", RecordedID: "ex-ref2", Blocking: []string{"ex-old1"}},
	}, []string{"ex-"})

	if len(r.Findings) != 1 {
		t.Fatalf("findings = %+v, want exactly one, for the renamed file", r.Findings)
	}
	for _, want := range []string{"ex-new1", "ex-old1", "ex-new1--docs.md", "ex-ref1 blocked_by", "ex-ref1 parent", "ex-ref2 blocking"} {
		if !strings.Contains(r.Findings[0].Text, want) {
			t.Errorf("finding lacks %q:\n%s", want, r.Findings[0].Text)
		}
	}
}

// A file that records the ID of another loaded item (a copy made by hand) is
// reported too, but no link dangles because of it.
func TestFileIDsReportsACopyWithoutDanglingLinks(t *testing.T) {
	var r Report
	r.fileIDs([]*item.Item{
		{ID: "ex-ok01", Path: "ex-ok01--fine.md", RecordedID: "ex-ok01"},
		{ID: "ex-copy", Path: "ex-copy--fine.md", RecordedID: "ex-ok01"},
		{ID: "ex-ref1", Path: "ex-ref1--ship.md", RecordedID: "ex-ref1", BlockedBy: []string{"ex-ok01"}},
	}, []string{"ex-"})

	if len(r.Findings) != 1 || !strings.Contains(r.Findings[0].Text, "ex-copy") || strings.Contains(r.Findings[0].Text, "dangle") {
		t.Fatalf("findings = %+v, want one for ex-copy without dangling links", r.Findings)
	}
}

// store writes the files into a fresh store and loads it.
func store(t *testing.T, cfg *config.Config, files map[string]string) *itemcore.Core {
	t.Helper()
	root := filepath.Join(t.TempDir(), "items")
	for name, content := range files {
		path := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	core := itemcore.New(root, cfg)
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}
	return core
}

func file(front string) string { return "---\ntitle: T\nstatus: todo\ntype: task\n" + front + "---\n" }

// One store with every kind of link finding: the rule names, the items, what
// --fix repairs and what only warns.
func TestCheckFindingsOfAStore(t *testing.T) {
	cfg := config.Default()
	core := store(t, cfg, map[string]string{
		"a--a.md":                  file("blocking: [b, c]\n"),
		"b--b.md":                  file("blocking: [c]\n"),
		"c--c.md":                  file("parent: gone\n"),
		"s--s.md":                  file("blocked_by: [s]\n"),
		"x--x.md":                  file("blocking: [y]\n"),
		"y--y.md":                  file("blocking: [x]\n"),
		"attachments/nobody/f.txt": "x",
	})

	report := Check(core, cfg, t.TempDir())

	type found struct {
		rule             Rule
		ids              string
		fixable, warning bool
	}
	var got []found
	for _, f := range report.Findings {
		got = append(got, found{f.Rule, strings.Join(f.ItemIDs, " "), f.Fixable, f.Warning})
	}
	want := []found{
		{BrokenLink, "c", true, false},
		{SelfLink, "s", true, false},
		{Cycle, "x y", false, false},
		{AttachmentOrphan, "", false, false},
		{RedundantEdge, "a c", true, true},
	}
	if !slices.Equal(got, want) {
		t.Errorf("findings = %+v\nwant %+v", got, want)
	}
	if issues, warnings := report.IssueCount(), report.WarningCount(); issues != 4 || warnings != 1 {
		t.Errorf("counts = %d, %d, want 4 issues and 1 warning", issues, warnings)
	}
}

// found returns the one finding of rule.
func found(t *testing.T, r Report, rule Rule) Finding {
	t.Helper()
	var out []Finding
	for _, f := range r.Findings {
		if f.Rule == rule {
			out = append(out, f)
		}
	}
	if len(out) != 1 {
		t.Fatalf("findings of %s = %+v, want one", rule, out)
	}
	return out[0]
}

func TestFindingsCarryFieldAndValue(t *testing.T) {
	cfg := config.Default()
	cfg.Display.Theme = "nix"
	cfg.Items.RequireFieldsOn = map[string][]string{"completed": {"commit", "summary"}}
	core := store(t, cfg, map[string]string{
		"a--a.md":                  "---\ntitle: A\nstatus: bogus\ntype: chore\npriority: urgentest\ntags: [\"Bad Tag\"]\nblocked_by: [gone]\n---\n",
		"m--m.md":                  "---\ntitle: M\nstatus: todo\ntype: milestone\nparent: t\n---\n",
		"t--t.md":                  file("blocking: [t]\n"),
		"c--c.md":                  "---\ntitle: C\nstatus: completed\ntype: task\ncommit: deadbeef\nsummary: done\n---\n",
		"r--r.md":                  "---\ntitle: R\nstatus: completed\ntype: task\n---\n",
		"attachments/nobody/f.txt": "x",
	})
	repo := t.TempDir()
	if out, err := exec.Command("git", "init", "-q", repo).CombinedOutput(); err != nil {
		t.Fatalf("git init: %v: %s", err, out)
	}

	report := Check(core, cfg, repo)

	for rule, want := range map[Rule][2]string{
		Theme:            {"display.theme", "nix"},
		UnknownType:      {"type", "chore"},
		UnknownStatus:    {"status", "bogus"},
		UnknownPriority:  {"priority", "urgentest"},
		InvalidTag:       {"tags", "Bad Tag"},
		InvalidParent:    {"parent", "t"},
		BrokenLink:       {"blocked_by", "gone"},
		SelfLink:         {"blocking", "t"},
		CommitNotFound:   {"commit", "deadbeef"},
		AttachmentOrphan: {"", ""},
		RequiredField:    {"commit, summary", "completed"},
	} {
		if f := found(t, report, rule); f.Field != want[0] || f.Value != want[1] {
			t.Errorf("%s: field, value = %q, %q, want %q, %q", rule, f.Field, f.Value, want[0], want[1])
		}
	}
	if f := found(t, report, AttachmentOrphan); f.File != "attachments/nobody" {
		t.Errorf("attachment-orphan file = %q", f.File)
	}
	want := []ItemRef{{ID: "m", Title: "M"}, {ID: "t", Title: "T"}}
	if f := found(t, report, InvalidParent); !slices.Equal(f.Items, want) {
		t.Errorf("invalid-parent items = %+v, want %+v", f.Items, want)
	}
}

// A skipped verification is about the repository, so it names no config file.
func TestSkippedCommitVerificationNamesNoFile(t *testing.T) {
	cfg := load(t, "lif:\n    require_fields_on:\n        completed: [commit]\n")
	core := store(t, cfg, map[string]string{"c--c.md": "---\ntitle: C\nstatus: completed\ntype: task\ncommit: deadbeef\n---\n"})
	if f := found(t, Check(core, cfg, t.TempDir()), CommitUnverified); f.File != "" {
		t.Errorf("file = %q, want none", f.File)
	}
}

// via is the path in order, which the sorted itemIds do not give, and items
// names what is archived too.
func TestCycleAndRedundantEdgeInPathOrder(t *testing.T) {
	cfg := config.Default()
	core := store(t, cfg, map[string]string{
		// a blocks c, c blocks b, b blocks a
		"a--a.md": file("blocking: [c]\n"),
		"b--b.md": file("blocking: [a]\n"),
		"c--c.md": file("blocking: [b]\n"),
		// x blocks z, z blocks y, and x blocks y directly
		"x--x.md":         file("blocking: [y, z]\n"),
		"archive/z--z.md": file("blocking: [y]\n"),
		"y--y.md":         file(""),
	})

	report := Check(core, cfg, t.TempDir())

	cycle := found(t, report, Cycle)
	if !slices.Equal(cycle.ItemIDs, []string{"a", "b", "c"}) || !slices.Equal(cycle.Via, []string{"a", "c", "b"}) || cycle.Field != "blocking" {
		t.Errorf("cycle itemIds %v via %v field %q, want [a b c], [a c b], blocking", cycle.ItemIDs, cycle.Via, cycle.Field)
	}
	edge := found(t, report, RedundantEdge)
	if !slices.Equal(edge.ItemIDs, []string{"x", "y"}) || !slices.Equal(edge.Via, []string{"z"}) {
		t.Errorf("edge itemIds %v via %v, want [x y], [z]", edge.ItemIDs, edge.Via)
	}
	want := []ItemRef{{ID: "x", Title: "T"}, {ID: "y", Title: "T"}, {ID: "z", Title: "T", Archived: true}}
	if !slices.Equal(edge.Items, want) {
		t.Errorf("edge items = %+v, want %+v", edge.Items, want)
	}
}

// load reads a configuration file.
func load(t *testing.T, yml string) *config.Config {
	t.Helper()
	path := filepath.Join(t.TempDir(), ".lif.yml")
	if err := os.WriteFile(path, []byte(yml), 0o644); err != nil {
		t.Fatal(err)
	}
	cfg, err := config.Load(path)
	if err != nil {
		t.Fatal(err)
	}
	return cfg
}

func TestSettingsFindingsCarryTheConfiguredValue(t *testing.T) {
	cfg := load(t, `lif:
    default_type: nope
    default_priority: bogus
    default_tags: ["Bad Tag"]
statuses:
    - name: todo
      color: nocolour
types:
    - name: task
      color: nohue
agent:
    default_effort: huge
`)
	report := Check(store(t, cfg, map[string]string{}), cfg, "")

	for rule, want := range map[Rule][2]string{
		DefaultType:     {"default_type", "nope"},
		DefaultPriority: {"default_priority", "bogus"},
		DefaultTags:     {"default_tags", "Bad Tag"},
		StatusColor:     {"statuses.color", "nocolour"},
		TypeColor:       {"types.color", "nohue"},
		DefaultEffort:   {"agent.default_effort", "huge"},
	} {
		f := found(t, report, rule)
		if f.Field != want[0] || f.Value != want[1] {
			t.Errorf("%s: field, value = %q, %q, want %q, %q", rule, f.Field, f.Value, want[0], want[1])
		}
		if f.File != filepath.Base(cfg.ConfigFile()) || f.File == "." {
			t.Errorf("%s: file = %q, want the config file", rule, f.File)
		}
	}
}

// A file renamed by hand: the finding names the recorded ID and the file, and
// --fix keeps the link that still points at that ID.
func TestRenamedFileAndItsKeptLink(t *testing.T) {
	cfg := config.Default()
	core := store(t, cfg, map[string]string{
		"new--x.md": "---\n# old\ntitle: T\nstatus: todo\ntype: task\n---\n",
		"r--r.md":   file("blocked_by: [old]\n"),
	})

	report := Check(core, cfg, "")

	if f := found(t, report, FileIDMismatch); f.Field != "id" || f.Value != "old" || f.File != "new--x.md" {
		t.Errorf("file-id-mismatch: field %q value %q file %q, want id, old, new--x.md", f.Field, f.Value, f.File)
	}
	if f := found(t, report, BrokenLink); f.Fixable {
		t.Errorf("broken link to the recorded ID is fixable: %+v", f)
	}
}

// Findings of one rule come in ID order, and the text of the prefix finding
// lists the prefixes in order: a report must not differ from call to call.
func TestFindingsKeepOneOrder(t *testing.T) {
	cfg := load(t, "lif:\n    prefix: ex-\n")
	files := map[string]string{}
	ids := []string{"aa-1", "bb-1", "cc-1", "dd-1", "ee-1", "ff-1"}
	for _, id := range ids {
		files[id+"--x.md"] = "---\ntitle: T\nstatus: bogus\ntype: task\n---\n"
	}
	files["aa-1--y.md"] = files["aa-1--x.md"]
	core := store(t, cfg, files)

	var report Report
	// The store hands out its items in a random order: one call can be in order
	// by chance.
	for range 20 {
		report = Check(core, cfg, "")
		var got []string
		for _, f := range report.Findings {
			if f.Rule == UnknownStatus {
				got = append(got, f.ItemIDs...)
			}
		}
		if !slices.Equal(got, ids) {
			t.Fatalf("unknown-status order = %v, want %v", got, ids)
		}
	}
	if f := found(t, report, PrefixConsistency); !strings.Contains(f.Text, "[aa- bb- cc- dd- ee- ff-]") {
		t.Errorf("prefixes out of order: %s", f.Text)
	}
	found(t, report, DuplicateID)
}
