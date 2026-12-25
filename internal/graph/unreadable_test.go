package graph

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/itemgraph"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func TestDeleteSkipsAnUnreadableLinkingItem(t *testing.T) {
	resolver, core := setupTestResolver(t)
	createTestItem(t, core, "other", "Other", "todo")
	bad := createTestItem(t, core, "bad", "Bad", "todo")
	bad.BlockedBy = []string{"other"}
	if err := core.Update(bad, nil); err != nil {
		t.Fatal(err)
	}
	badFile := filepath.Join(core.Root(), bad.Path)
	conflict := "---\ntitle: Bad\n<<<<<<< HEAD\nstatus: todo\n=======\nstatus: completed\n>>>>>>> other\n---\n"
	if err := os.WriteFile(badFile, []byte(conflict), 0644); err != nil {
		t.Fatal(err)
	}

	if _, err := resolver.Mutation().DeleteItem(context.Background(), "other", nil); err != nil {
		t.Fatalf("DeleteItem() = %v", err)
	}
	if data, err := os.ReadFile(badFile); err != nil || string(data) != conflict {
		t.Errorf("%s changed: %q, %v", badFile, data, err)
	}
	if b, err := core.Get("bad"); err != nil || b.Title != "Bad" {
		t.Errorf("Get(bad) = %+v, %v, want the last known state", b, err)
	}
}

func TestWritesThatNeedAnUnreadableItemAreRefused(t *testing.T) {
	ctx := context.Background()
	title, status := "new", "in-progress"
	tests := []struct {
		name  string
		write func(m MutationResolver, etag string) error
	}{
		{"update without ifMatch", func(m MutationResolver, _ string) error {
			_, err := m.UpdateItem(ctx, "bad", model.UpdateItemInput{Title: &title})
			return err
		}},
		{"update with ifMatch", func(m MutationResolver, etag string) error {
			_, err := m.UpdateItem(ctx, "bad", model.UpdateItemInput{Title: &title, IfMatch: &etag})
			return err
		}},
		{"delete", func(m MutationResolver, _ string) error {
			_, err := m.DeleteItem(ctx, "bad", nil)
			return err
		}},
		{"removal of a link it declares", func(m MutationResolver, _ string) error {
			_, err := m.UpdateItem(ctx, "other", model.UpdateItemInput{RemoveBlocking: []string{"bad"}})
			return err
		}},
		// The status of "other" changes too, so its gate task would run.
		{"removal of its link with a change of the other", func(m MutationResolver, _ string) error {
			_, err := m.UpdateItem(ctx, "other", model.UpdateItemInput{Status: &status, RemoveBlocking: []string{"bad"}})
			return err
		}},
		// Also what a placement among siblings writes through: all or nothing.
		{"batch that writes a readable item first", func(m MutationResolver, _ string) error {
			_, err := m.UpdateItems(ctx, []*model.ItemChangeInput{
				{ID: "third", Input: &model.UpdateItemInput{Title: &title}},
				{ID: "bad", Input: &model.UpdateItemInput{Title: &title}},
			})
			return err
		}},
		{"archive", func(m MutationResolver, _ string) error {
			_, err := m.ArchiveItem(ctx, "bad")
			return err
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			resolver, core := setupTestResolver(t)
			createTestItem(t, core, "other", "Other", "todo")
			createTestItem(t, core, "third", "Third", "todo")
			bad := createTestItem(t, core, "bad", "Bad", "todo")
			bad.BlockedBy = []string{"other"}
			if err := core.Update(bad, nil); err != nil {
				t.Fatal(err)
			}
			etag := bad.ETag()

			badFile := filepath.Join(core.Root(), bad.Path)
			files := []string{badFile}
			for _, id := range []string{"other", "third"} {
				b, _ := core.Get(id)
				files = append(files, filepath.Join(core.Root(), b.Path))
			}
			conflict := "---\ntitle: Bad\n<<<<<<< HEAD\nstatus: todo\n=======\nstatus: completed\n>>>>>>> other\n---\n"
			if err := os.WriteFile(badFile, []byte(conflict), 0644); err != nil {
				t.Fatal(err)
			}
			var before []string
			for _, f := range files {
				data, err := os.ReadFile(f)
				if err != nil {
					t.Fatal(err)
				}
				before = append(before, string(data))
			}

			// Refused before the gate tasks, which may change things themselves.
			resolver.BeforeMutation = func(m itemgraph.Mutation) (bool, error) {
				t.Errorf("a gate task ran for %s", m.Item.ID)
				return true, nil
			}

			err := tt.write(resolver.Mutation(), etag)
			if err == nil || !strings.Contains(err.Error(), "cannot read "+bad.Path+",") || strings.Contains(err.Error(), core.Root()) {
				t.Errorf("error = %v, want one naming %s relative to the store", err, bad.Path)
			}
			// Also not after a first write, which "changed" below misses within one second.
			if err != nil && strings.Contains(err.Error(), "is written") {
				t.Errorf("error = %v, want a refusal before any write", err)
			}
			for i, f := range files {
				if data, err := os.ReadFile(f); err != nil || string(data) != before[i] {
					t.Errorf("%s changed: %q, %v", f, data, err)
				}
			}
			if n := len(core.All()); n != 3 {
				t.Errorf("store holds %d items, want 3", n)
			}
		})
	}
}
