package itemcore

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRefusedWriteFindsDeeplyMovedFile(t *testing.T) {
	core, root := setupTestCore(t)
	b := createTestItem(t, core, "tp-deep", "Deep", "todo")
	events, unsub := core.Subscribe()
	defer unsub()

	moved := filepath.Join("a", "b", filepath.Base(b.Path))
	if err := os.MkdirAll(filepath.Join(root, "a", "b"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(filepath.Join(root, b.Path), filepath.Join(root, moved)); err != nil {
		t.Fatal(err)
	}

	stale := "stale"
	if err := core.Update(b.Clone(), &stale); err == nil {
		t.Fatal("stale write accepted")
	}
	select {
	case got := <-events:
		if len(got) != 1 || got[0].Type != EventUpdated || got[0].Item.Path != moved {
			t.Errorf("events = %+v, want one UPDATED at %s", got, moved)
		}
	default:
		t.Fatal("no event")
	}
}
