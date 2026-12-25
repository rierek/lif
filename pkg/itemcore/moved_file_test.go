package itemcore

import (
	"io/fs"
	"path/filepath"
	"slices"
	"strconv"
	"testing"

	"github.com/rierek/lif/pkg/config"
)

// A rename or an archive moves the file and keeps its bytes, so the etag of a
// copy read before still matches: the write goes to where the item is now, and
// the store keeps one file of it.
func TestUpdateAfterTheFileMoved(t *testing.T) {
	const id = "test-mv01"
	moves := map[string]func(c *Core) error{
		"rename": func(c *Core) error {
			slug := "zz-later-in-path-order"
			plan, err := c.PlanRenameSlug(id, &slug, false)
			if err != nil {
				return err
			}
			return c.ApplyRename(plan)
		},
		"archive": func(c *Core) error { return c.Archive(id, nil) },
	}
	for name, move := range moves {
		for _, withIfMatch := range []bool{false, true} {
			t.Run(name+", ifMatch "+strconv.FormatBool(withIfMatch), func(t *testing.T) {
				core, root := setupTestCore(t)
				createTestItem(t, core, id, "Moved", "completed")
				b, err := core.Get(id)
				if err != nil {
					t.Fatal(err)
				}
				var ifMatch *string
				if withIfMatch {
					etag := b.ETag()
					ifMatch = &etag
				}
				if err := move(core); err != nil {
					t.Fatal(err)
				}
				moved, err := core.Get(id)
				if err != nil {
					t.Fatal(err)
				}

				b.Tags = []string{"kept"}
				if err := core.Update(b, ifMatch); err != nil {
					t.Fatal(err)
				}

				var files []string
				err = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
					if err == nil && !d.IsDir() && filepath.Ext(path) == ".md" {
						rel, _ := filepath.Rel(root, path)
						files = append(files, filepath.ToSlash(rel))
					}
					return err
				})
				if err != nil {
					t.Fatal(err)
				}
				if !slices.Equal(files, []string{moved.Path}) {
					t.Errorf("files = %v, want only %s", files, moved.Path)
				}
				fresh := New(root, config.Default())
				if err := fresh.Load(); err != nil {
					t.Fatal(err)
				}
				if got, err := fresh.Get(id); err != nil || !slices.Equal(got.Tags, []string{"kept"}) {
					t.Errorf("after a reload: %v, %v, want the tag", got, err)
				}
			})
		}
	}
}
