package item

import (
	"encoding/json"
	"os"
	"slices"
	"testing"
	"time"
)

type orderFixture struct {
	Config struct {
		Statuses        []string `json:"statuses"`
		Priorities      []string `json:"priorities"`
		Types           []string `json:"types"`
		DefaultPriority string   `json:"defaultPriority"`
	} `json:"config"`
	Items []struct {
		ID        string  `json:"id"`
		Title     string  `json:"title"`
		Status    string  `json:"status"`
		Priority  string  `json:"priority"`
		Type      string  `json:"type"`
		Order     string  `json:"order"`
		Parent    string  `json:"parent"`
		CreatedAt *string `json:"createdAt"`
		UpdatedAt *string `json:"updatedAt"`
	} `json:"items"`
	Cases []struct {
		Name     string   `json:"name"`
		Key      string   `json:"key"`
		Desc     bool     `json:"desc"`
		Expected []string `json:"expected"`
	} `json:"cases"`
}

func fixtureTime(t *testing.T, s *string) *time.Time {
	t.Helper()
	if s == nil {
		return nil
	}
	v, err := time.Parse(time.RFC3339, *s)
	if err != nil {
		t.Fatal(err)
	}
	return &v
}

// TestOrderFixture runs every case of testdata/order-fixture.json against the
// Sorter. Every key but "order" must give the same result for the items in
// reverse input order: ties end on the ID, never on the input order.
func TestOrderFixture(t *testing.T) {
	raw, err := os.ReadFile("testdata/order-fixture.json")
	if err != nil {
		t.Fatal(err)
	}
	var fx orderFixture
	if err := json.Unmarshal(raw, &fx); err != nil {
		t.Fatal(err)
	}
	var items []*Item
	for _, f := range fx.Items {
		items = append(items, &Item{
			ID: f.ID, Title: f.Title, Status: f.Status, Priority: f.Priority, Type: f.Type,
			Order: f.Order, Parent: f.Parent,
			CreatedAt: fixtureTime(t, f.CreatedAt), UpdatedAt: fixtureTime(t, f.UpdatedAt),
		})
	}
	keys := map[string]string{
		"default": SortDefault, "order": SortOrder, "priority": SortPriority, "updated": SortUpdated,
		"created": SortCreated, "title": SortTitle, "status": SortStatus, "id": SortID, "default-flat": SortDefaultFlat,
	}
	s := NewSorter(fx.Config.Statuses, fx.Config.Priorities, fx.Config.Types, fx.Config.DefaultPriority)

	for _, c := range fx.Cases {
		key, ok := keys[c.Key]
		if !ok {
			t.Fatalf("case %q: unknown key %q", c.Name, c.Key)
		}
		inputs := [][]*Item{slices.Clone(items)}
		if key != SortOrder {
			rev := slices.Clone(items)
			slices.Reverse(rev)
			inputs = append(inputs, rev)
		}
		for i, in := range inputs {
			s.Sort(in, key, c.Desc)
			if got := ids(in); !slices.Equal(got, c.Expected) {
				t.Errorf("case %q (input %d) = %v, want %v", c.Name, i, got, c.Expected)
			}
		}
	}
}
