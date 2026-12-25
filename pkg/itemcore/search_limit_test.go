package itemcore

import (
	"fmt"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

// Bleve's default hit cap is 1,000; a body-only hit beyond it must not vanish.
func TestSearchReturnsMoreThanThousandBodyHits(t *testing.T) {
	if testing.Short() {
		t.Skip("generated 1100-item store")
	}
	core, _ := setupTestCore(t)
	defer core.Close()
	const n = 1100
	for i := 0; i < n; i++ {
		b := &item.Item{ID: fmt.Sprintf("s%04d", i), Slug: fmt.Sprintf("s%04d", i), Title: "plain", Status: "todo", Body: "rareword inside"}
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}
	got, err := core.Search("rareword")
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != n {
		t.Errorf("Search returned %d items, want %d", len(got), n)
	}
}
