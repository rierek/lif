package itemcore

import (
	"errors"
	"testing"

	"github.com/rierek/lif/pkg/item"
)

// Of two copies of an item that was never saved the second write is refused, as
// it is for a saved one.
func TestSecondWriteOfAnUnsavedCopyIsRefused(t *testing.T) {
	c, _ := setupTestCore(t)
	if err := c.Create(&item.Item{ID: "x-1", Slug: "a", Title: "A", Status: "todo"}, WithPersist(false)); err != nil {
		t.Fatal(err)
	}
	first, second := mustGet(t, c, "x-1"), mustGet(t, c, "x-1")
	first.Title, second.Body = "first", "second"
	if err := c.Update(first, nil, WithPersist(false)); err != nil {
		t.Fatal(err)
	}
	var mismatch *ETagMismatchError
	if err := c.Update(second, nil, WithPersist(false)); !errors.As(err, &mismatch) || !mismatch.Implicit {
		t.Errorf("Update = %v, want an implicit etag mismatch", err)
	}
	if got := mustGet(t, c, "x-1").Title; got != "first" {
		t.Errorf("title = %q, want the first write kept", got)
	}
}
