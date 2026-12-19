package graph

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
	"github.com/rierek/lif/pkg/views"
)

func viewIDs(set *model.SavedViews) []string {
	out := make([]string, len(set.Views))
	for i, v := range set.Views {
		out[i] = v.ID
	}
	return out
}

func TestQueryViewsStarterSet(t *testing.T) {
	for _, tc := range []struct {
		name     string
		statuses []config.StatusOverride
		want     []string
	}{
		{"without to-review", nil, []string{"in-progress", "blocked"}},
		{"with to-review", []config.StatusOverride{{Name: "to-review"}}, []string{"in-progress", "to-review", "blocked"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			resolver, core := setupTestResolver(t)
			core.Config().Statuses = tc.statuses
			got, err := resolver.Query().Views(context.Background())
			if err != nil {
				t.Fatal(err)
			}
			if ids := viewIDs(got); !reflect.DeepEqual(ids, tc.want) {
				t.Errorf("starter views = %v, want %v", ids, tc.want)
			}
			if got.Home != nil {
				t.Errorf("home = %q, want none", *got.Home)
			}
		})
	}
}

func TestSetViewsWritesAndQueryReadsThem(t *testing.T) {
	resolver, _ := setupTestResolver(t)
	ctx := context.Background()
	start, err := resolver.Query().Views(ctx)
	if err != nil {
		t.Fatal(err)
	}

	home := "bugs"
	in := []*views.View{{ID: "bugs", Name: "Bugs", Query: "f.type=bug"}, {ID: "mine", Name: "Mine", Query: "q=erik"}}
	written, err := resolver.Mutation().SetViews(ctx, in, &home, start.Version)
	if err != nil {
		t.Fatal(err)
	}
	if written.Version == start.Version {
		t.Error("version did not change with the write")
	}
	got, err := resolver.Query().Views(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, written) || !reflect.DeepEqual(viewIDs(got), []string{"bugs", "mine"}) || got.Home == nil || *got.Home != "bugs" {
		t.Errorf("query after write = %+v, mutation answered %+v", got, written)
	}
}

func TestSetViewsStaleVersionIsAConflictAndChangesNothing(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	start, _ := resolver.Query().Views(ctx)
	if _, err := resolver.Mutation().SetViews(ctx, []*views.View{{ID: "a", Name: "A"}}, nil, start.Version); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(core.Root(), views.FileName)
	before, _ := os.ReadFile(path)

	_, err := resolver.Mutation().SetViews(ctx, nil, nil, start.Version)
	var mismatch *itemcore.ETagMismatchError
	if !errors.As(err, &mismatch) {
		t.Fatalf("stale write error = %v, want an ETagMismatchError (CONFLICT)", err)
	}
	if after, _ := os.ReadFile(path); string(after) != string(before) {
		t.Errorf("views.yml changed to %q", after)
	}
}

func TestSetViewsEmptyListStaysEmpty(t *testing.T) {
	resolver, _ := setupTestResolver(t)
	ctx := context.Background()
	start, _ := resolver.Query().Views(ctx)
	if _, err := resolver.Mutation().SetViews(ctx, []*views.View{}, nil, start.Version); err != nil {
		t.Fatal(err)
	}
	got, err := resolver.Query().Views(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Views) != 0 {
		t.Errorf("views = %v after deleting all, want none", viewIDs(got))
	}
}

func TestSetViewsDeletingHomeClearsIt(t *testing.T) {
	resolver, _ := setupTestResolver(t)
	ctx := context.Background()
	start, _ := resolver.Query().Views(ctx)
	home := "a"
	set, err := resolver.Mutation().SetViews(ctx, []*views.View{{ID: "a", Name: "A"}, {ID: "b", Name: "B"}}, &home, start.Version)
	if err != nil {
		t.Fatal(err)
	}
	set, err = resolver.Mutation().SetViews(ctx, []*views.View{{ID: "b", Name: "B"}}, &home, set.Version)
	if err != nil {
		t.Fatal(err)
	}
	if set.Home != nil {
		t.Errorf("home = %q after deleting its view, want none", *set.Home)
	}
}

func TestSetViewsRefusesDuplicateNames(t *testing.T) {
	resolver, _ := setupTestResolver(t)
	ctx := context.Background()
	start, _ := resolver.Query().Views(ctx)
	_, err := resolver.Mutation().SetViews(ctx, []*views.View{{ID: "a", Name: "Bugs"}, {ID: "b", Name: "bugs"}}, nil, start.Version)
	var invalid *itemcore.ValidationError
	if !errors.As(err, &invalid) {
		t.Errorf("error = %v, want a ValidationError (VALIDATION_ERROR)", err)
	}
}

func TestQueryViewsMalformedFileIsAnError(t *testing.T) {
	resolver, core := setupTestResolver(t)
	if err := os.WriteFile(filepath.Join(core.Root(), views.FileName), []byte("views: [\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := resolver.Query().Views(context.Background()); err == nil {
		t.Error("Views() over an unparsable file succeeded")
	}
}
