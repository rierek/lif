package graph

import (
	"context"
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
