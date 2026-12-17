package graph

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/itemgraph/model"
)

// A title edit that makes an item start to match the search text must reach
// an itemIdsChanged subscriber: the set is recomputed after the search index
// holds the new title.
// Integration check only: without the watcher fix it fails just some of the
// time (batch map order). The deterministic proof is in pkg/itemcore
// watcher_reslug_test.go.
func TestItemIdsChangedSearchFollowsTitleEdit(t *testing.T) {
	for _, mode := range []string{"update", "rename"} {
		t.Run(mode, func(t *testing.T) {
			resolver, core := setupTestResolver(t)
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			if err := core.StartWatching(); err != nil {
				t.Fatal(err)
			}
			defer core.Unwatch()

			createTestItem(t, core, "a1", "alpha zebra", "todo")
			createTestItem(t, core, "b1", "plain beta", "todo")
			time.Sleep(150 * time.Millisecond) // let the create events pass the watcher

			ch, err := resolver.Subscription().ItemIdsChanged(ctx, &model.ItemFilter{Search: stringPtr("zebra")})
			if err != nil {
				t.Fatal(err)
			}
			got, _ := recvWithin(t, ch, 2*time.Second, "the initial set")
			if !slices.Equal(got, []string{"a1"}) {
				t.Fatalf("initial set = %v, want [a1]", got)
			}

			switch mode {
			case "update":
				b, err := core.Get("b1")
				if err != nil {
					t.Fatal(err)
				}
				b.Title = "gamma zebra"
				if err := core.Update(b, nil); err != nil {
					t.Fatal(err)
				}
			case "rename":
				b, _ := core.Get("b1")
				path := filepath.Join(core.Root(), b.Path)
				raw, err := os.ReadFile(path)
				if err != nil {
					t.Fatal(err)
				}
				edited := []byte(strings.Replace(string(raw), "plain beta", "gamma zebra", 1))
				if err := os.WriteFile(path, edited, 0o644); err != nil {
					t.Fatal(err)
				}
				// A title edit re-slugs the file: the old path goes, the new one appears.
				if err := os.Rename(path, filepath.Join(core.Root(), "b1--gamma-zebra.md")); err != nil {
					t.Fatal(err)
				}
			}

			deadline := time.After(5 * time.Second)
			for {
				select {
				case ids := <-ch:
					if slices.Contains(ids, "b1") {
						return
					}
				case <-deadline:
					t.Fatal("set never gained b1 after the title edit")
				}
			}
		})
	}
}
