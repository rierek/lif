package itemcore

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"

	"github.com/fsnotify/fsnotify"
)

// A title edit re-slugs the file, so one debounce batch holds the gone old
// path and the new path of the same item. The item must survive whichever
// order the batch is walked in.
func TestHandleChangesReslugKeepsItem(t *testing.T) {
	core, _ := setupTestCore(t)
	if err := core.StartWatching(); err != nil {
		t.Fatal(err)
	}
	defer core.Unwatch()

	for i := range 50 {
		id := fmt.Sprintf("r%d", i)
		b := createTestItem(t, core, id, "before", "todo")
		oldPath := filepath.Join(core.Root(), b.Path)
		newPath := filepath.Join(core.Root(), id+"--after.md")
		if err := os.Rename(oldPath, newPath); err != nil {
			t.Fatal(err)
		}

		core.handleChanges(map[string]fsnotify.Op{oldPath: fsnotify.Rename, newPath: fsnotify.Create})

		got, err := core.Get(id)
		if err != nil {
			t.Fatalf("item %s lost after its file was re-slugged: %v", id, err)
		}
		if got.Path != id+"--after.md" {
			t.Fatalf("item %s path = %q, want the new file", id, got.Path)
		}
	}
}
