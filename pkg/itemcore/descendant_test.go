package itemcore

import (
	"testing"

	"github.com/rierek/lif/pkg/item"
)

func TestIsDescendantOf(t *testing.T) {
	core, _ := setupTestCore(t)
	defer core.Close()

	for _, b := range []*item.Item{
		{ID: "root", Slug: "root", Title: "Root"},
		{ID: "kid", Slug: "kid", Title: "Kid", Parent: "root"},
		{ID: "grandkid", Slug: "grandkid", Title: "Grandkid", Parent: "kid"},
		{ID: "other", Slug: "other", Title: "Other"},
	} {
		if err := core.Create(b); err != nil {
			t.Fatal(err)
		}
	}

	cases := []struct {
		item, ancestor string
		want           bool
	}{
		{"kid", "root", true},
		{"grandkid", "root", true},
		{"grandkid", "kid", true},
		{"root", "root", false},
		{"root", "kid", false},
		{"other", "root", false},
		{"missing", "root", false},
	}
	for _, c := range cases {
		if got := core.IsDescendantOf(c.item, c.ancestor); got != c.want {
			t.Errorf("IsDescendantOf(%q, %q) = %v, want %v", c.item, c.ancestor, got, c.want)
		}
	}
}
