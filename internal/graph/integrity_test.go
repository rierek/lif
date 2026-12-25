package graph

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/99designs/gqlgen/client"
	"github.com/99designs/gqlgen/graphql/handler"
	"github.com/99designs/gqlgen/graphql/handler/transport"

	"github.com/rierek/lif/pkg/integrity"
	"github.com/rierek/lif/pkg/item"
)

// The report as a client reads it: rule names, item IDs as a list even when
// empty, and the two counts.
func TestIntegrityOverGraphQL(t *testing.T) {
	resolver, core := setupTestResolver(t)
	if err := core.Create(&item.Item{ID: "a", Slug: "a", Title: "A", Status: "todo", Type: "task", BlockedBy: []string{"gone"}}); err != nil {
		t.Fatal(err)
	}
	srv := handler.New(NewExecutableSchema(Config{Resolvers: resolver}))
	srv.AddTransport(transport.POST{})

	var got struct {
		Integrity struct {
			IssueCount, WarningCount int
			Findings                 []struct {
				Rule    string
				ItemIds []string
				Fixable bool
			}
		}
	}
	client.New(srv).MustPost(`{ integrity { issueCount warningCount findings { rule itemIds fixable } } }`, &got)

	in := got.Integrity
	if in.IssueCount != 1 || in.WarningCount != 0 || len(in.Findings) != 1 {
		t.Fatalf("integrity = %+v, want one issue", in)
	}
	if f := in.Findings[0]; f.Rule != "broken-link" || len(f.ItemIds) != 1 || f.ItemIds[0] != "a" || !f.Fixable {
		t.Errorf("finding = %+v, want a fixable broken-link on a", f)
	}
}

func TestIntegrityChangedFollowsTheStore(t *testing.T) {
	resolver, core := setupTestResolver(t)
	if err := core.StartWatching(); err != nil {
		t.Fatal(err)
	}
	defer core.Unwatch()
	task := &item.Item{ID: "a", Slug: "a", Title: "A", Status: "todo", Type: "task"}
	if err := core.Create(task); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ch, err := resolver.Subscription().IntegrityChanged(ctx)
	if err != nil {
		t.Fatal(err)
	}
	next := func(what string) *integrity.Report {
		t.Helper()
		got, ok := recvWithin(t, ch, 2*time.Second, what)
		if !ok {
			t.Fatalf("%s: channel closed", what)
		}
		return got
	}
	if got := next("first report"); got.IssueCount() != 0 {
		t.Fatalf("first report = %+v, want no issue", got.Findings)
	}
	task.Status = "bogus"
	if err := core.Update(task, nil); err != nil {
		t.Fatal(err)
	}
	if got := next("report after the edit"); got.IssueCount() != 1 || got.Findings[0].Rule != integrity.UnknownStatus {
		t.Fatalf("report after the edit = %+v, want unknown-status", got.Findings)
	}
}

// reportWith reads reports until one has want findings of rule and returns
// them; a write can reach the watcher in two steps.
func reportWith(t *testing.T, ch <-chan *integrity.Report, what string, rule integrity.Rule, want int) []integrity.Finding {
	t.Helper()
	for {
		got, ok := recvWithin(t, ch, 2*time.Second, what)
		if !ok {
			t.Fatalf("%s: channel closed", what)
		}
		var out []integrity.Finding
		for _, f := range got.Findings {
			if f.Rule == rule {
				out = append(out, f)
			}
		}
		if len(out) == want {
			return out
		}
	}
}

// A file a running server cannot read is a finding with its own values; the
// failed read and the repair each send a report, with no other change.
func TestIntegrityChangedFollowsAnUnreadableFile(t *testing.T) {
	resolver, core := setupTestResolver(t)
	if err := core.Create(&item.Item{ID: "a", Slug: "a", Title: "A", Status: "todo", Type: "task"}); err != nil {
		t.Fatal(err)
	}
	if err := core.StartWatching(); err != nil {
		t.Fatal(err)
	}
	defer core.Unwatch()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ch, err := resolver.Subscription().IntegrityChanged(ctx)
	if err != nil {
		t.Fatal(err)
	}
	until := func(what string, want int) []integrity.Finding {
		t.Helper()
		return reportWith(t, ch, what, integrity.UnreadableFile, want)
	}
	until("first report", 0)

	path := filepath.Join(core.Root(), "a--a.md")
	good, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	conflicted := "---\ntitle: A\n<<<<<<< HEAD\nstatus: todo\n=======\nstatus: draft\n>>>>>>> other\n---\n"
	if err := os.WriteFile(path, []byte(conflicted), 0o644); err != nil {
		t.Fatal(err)
	}
	f := until("report after the conflict", 1)[0]
	want := []integrity.ItemRef{{ID: "a", Title: "A"}}
	if f.File != "a--a.md" || f.ConflictLine != 3 || f.Worktree != "" || f.Reason == "" || !slices.Equal(f.Items, want) {
		t.Errorf("finding = %+v, want a--a.md with markers at line 3 and item a", f)
	}
	// A file never read before has no item; removing it clears the finding.
	stray := filepath.Join(core.Root(), "b--b.md")
	if err := os.WriteFile(stray, []byte("---\ntitle: [\n---\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	two := until("report with a second bad file", 2)
	if two[1].File != "b--b.md" || len(two[1].ItemIDs) != 0 || two[1].ConflictLine != 0 || two[1].Reason == "" {
		t.Errorf("finding = %+v, want b--b.md without an item", two[1])
	}
	if err := os.Remove(stray); err != nil {
		t.Fatal(err)
	}
	until("report after the removal", 1)

	if err := os.WriteFile(path, good, 0o644); err != nil {
		t.Fatal(err)
	}
	until("report after the repair", 0)
}

// A second file for an ID, and the removal of either one, each send a report
// while the server runs; the file that stays serves the item.
func TestIntegrityChangedFollowsADuplicateID(t *testing.T) {
	resolver, core := setupTestResolver(t)
	write := func(name string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(core.Root(), name), []byte("---\ntitle: "+name+"\nstatus: todo\ntype: task\n---\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	remove := func(name string) {
		t.Helper()
		if err := os.Remove(filepath.Join(core.Root(), name)); err != nil {
			t.Fatal(err)
		}
	}
	write("a--a.md")
	write("a--b.md") // there before the server: the walk of the load finds it
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}
	if err := core.StartWatching(); err != nil {
		t.Fatal(err)
	}
	defer core.Unwatch()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ch, err := resolver.Subscription().IntegrityChanged(ctx)
	if err != nil {
		t.Fatal(err)
	}
	until := func(what string, want int) {
		t.Helper()
		reportWith(t, ch, what, integrity.DuplicateID, want)
	}
	until("first report", 1)
	remove("a--a.md") // the file that does not serve the item
	until("report after the extra file went", 0)
	write("a--c.md")
	until("report after a second file appeared", 1)
	remove("a--c.md") // the file that serves the item since it appeared
	until("report after the serving file went", 0)
	got, err := core.Get("a")
	if err != nil || got.Path != "a--b.md" {
		t.Errorf("item a = %+v, %v, want it served by a--b.md", got, err)
	}
}

// A cancelled subscription leaves the core: one that stayed would read nothing
// and fill up.
func TestLiveLeavesTheCoreWhenCancelled(t *testing.T) {
	resolver, core := setupTestResolver(t)
	var warnings bytes.Buffer
	core.SetWarnWriter(&warnings)
	ctx, cancel := context.WithCancel(context.Background())
	ch, err := resolver.Subscription().ProgressChanged(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := recvWithin(t, ch, 2*time.Second, "first list"); !ok {
		t.Fatal("channel closed")
	}
	cancel()
	if _, ok := recvWithin(t, ch, 2*time.Second, "close"); ok {
		t.Fatal("got a list after cancel")
	}
	task := createTestItem(t, core, "t", "T", "todo")
	for i := range 40 {
		content := fmt.Sprintf("---\ntitle: T%d\nstatus: todo\n---\n", i)
		if err := os.WriteFile(filepath.Join(core.Root(), task.Path), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
		if err := core.ReloadItem(task.ID); err != nil {
			t.Fatal(err)
		}
	}
	if warnings.Len() > 0 {
		t.Errorf("warnings after cancel: %s", &warnings)
	}
}
