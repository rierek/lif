package item

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
	"testing"
)

var placements = []Placement{PlaceFirst, PlaceLast, PlaceUp, PlaceDown, PlaceBefore, PlaceAfter}

func placeSorter() *Sorter {
	return NewSorter([]string{"todo"}, []string{"critical", "high", "normal", "low"}, []string{"task", "bug"}, "normal")
}

// placeGroup builds a sorted sibling group from "id" (no order) and "id=key".
func placeGroup(specs ...string) []*Item {
	group := make([]*Item, len(specs))
	for i, spec := range specs {
		id, key, _ := strings.Cut(spec, "=")
		group[i] = &Item{ID: id, Title: id, Status: "todo", Order: key}
	}
	placeSorter().Sort(group, SortDefault, false)
	return group
}

// applyPlacement writes the changes into a copy of group and returns it sorted again.
func applyPlacement(group []*Item, changes []OrderChange) []*Item {
	out := make([]*Item, len(group))
	for i, it := range group {
		c := *it
		for _, ch := range changes {
			if ch.ID == c.ID {
				c.Order = ch.Order
			}
		}
		out[i] = &c
	}
	placeSorter().Sort(out, SortDefault, false)
	return out
}

func idsOf(items []*Item) string {
	ids := make([]string, len(items))
	for i, it := range items {
		ids[i] = it.ID
	}
	return strings.Join(ids, " ")
}

func changedIDs(changes []OrderChange) string {
	ids := make([]string, len(changes))
	for i, c := range changes {
		ids[i] = c.ID
	}
	return strings.Join(ids, " ")
}

func TestPlaceTargetsTheRequestedIndex(t *testing.T) {
	group := placeGroup("a=A", "b=B", "c=C", "d=D")
	for _, tc := range []struct {
		id, anchor, want string
		pos              Placement
	}{
		{"c", "", "c a b d", PlaceFirst},
		{"b", "", "a c d b", PlaceLast},
		{"c", "", "a c b d", PlaceUp},
		{"b", "", "a c b d", PlaceDown},
		{"d", "b", "a d b c", PlaceBefore},
		{"a", "c", "b c a d", PlaceAfter},
	} {
		changes, err := Place(group, tc.id, tc.pos, tc.anchor)
		if err != nil {
			t.Fatalf("%s %s: %v", tc.pos, tc.id, err)
		}
		if got := idsOf(applyPlacement(group, changes)); got != tc.want {
			t.Errorf("%s %s %s = %q, want %q", tc.pos, tc.id, tc.anchor, got, tc.want)
		}
	}
}

func TestPlaceInTheOrderedPartChangesOnlyTheItem(t *testing.T) {
	group := placeGroup("a=A", "b=B", "c", "d")
	for _, tc := range []struct {
		id, anchor string
		pos        Placement
	}{
		{"d", "", PlaceFirst},
		{"d", "b", PlaceBefore},
		{"d", "b", PlaceAfter}, // the end of the ordered part
		{"a", "c", PlaceBefore},
	} {
		changes, err := Place(group, tc.id, tc.pos, tc.anchor)
		if err != nil || changedIDs(changes) != tc.id {
			t.Errorf("%s %s %s: changes = %v, err = %v, want one for %s", tc.pos, tc.id, tc.anchor, changes, err, tc.id)
		}
	}
}

func TestPlaceKeysTheUnorderedSiblingsBeforeTheTarget(t *testing.T) {
	group := placeGroup("a=A", "b", "c", "d", "e")
	changes, err := Place(group, "a", PlaceAfter, "d")
	if err != nil {
		t.Fatal(err)
	}
	if got := changedIDs(changes); got != "b c d a" {
		t.Fatalf("changed = %q, want the unordered siblings before the target, then the item", got)
	}
	if got := idsOf(applyPlacement(group, changes)); got != "b c d a e" {
		t.Errorf("order = %q", got)
	}
}

func TestPlaceWhereItStandsChangesNothing(t *testing.T) {
	group := placeGroup("a=A", "b", "c")
	for _, tc := range []struct {
		id, anchor string
		pos        Placement
	}{
		{"a", "", PlaceFirst},
		{"a", "", PlaceUp},
		{"c", "", PlaceLast},
		{"c", "", PlaceDown},
		{"b", "c", PlaceBefore},
		{"b", "a", PlaceAfter},
	} {
		changes, err := Place(group, tc.id, tc.pos, tc.anchor)
		if err != nil || len(changes) != 0 {
			t.Errorf("%s %s %s: changes = %v, err = %v, want none", tc.pos, tc.id, tc.anchor, changes, err)
		}
	}
}

func TestPlaceRefusalsNameTheItems(t *testing.T) {
	group := placeGroup("a=A", "b=V", "c=V", "d=x")
	for _, tc := range []struct {
		id, anchor string
		pos        Placement
		names      []string
	}{
		{"a", "zz", PlaceBefore, []string{"a", "zz"}},
		{"a", "", PlaceAfter, []string{"a"}},
		{"a", "a", PlaceAfter, []string{"a"}},
		{"zz", "", PlaceFirst, []string{"zz"}},
		{"d", "c", PlaceBefore, []string{"b", "c"}},
		{"a", "b", PlaceAfter, []string{"b", "c"}},
	} {
		changes, err := Place(group, tc.id, tc.pos, tc.anchor)
		if err == nil {
			t.Errorf("%s %s %q: changes = %v, want an error", tc.pos, tc.id, tc.anchor, changes)
			continue
		}
		for _, name := range tc.names {
			if !strings.Contains(err.Error(), name) {
				t.Errorf("%s %s %q: error %q does not name %q", tc.pos, tc.id, tc.anchor, err, name)
			}
		}
	}
}

// Every position on generated groups of 0 to 8 siblings: the item lands at the
// target index and all other siblings keep their relative order.
func TestPlacePropertyOnGeneratedGroups(t *testing.T) {
	rng := rand.New(rand.NewPCG(1, 2))
	priorities := []string{"", "critical", "high", "low"}
	for siblings := 0; siblings <= 8; siblings++ {
		for round := range 200 {
			group := make([]*Item, siblings+1)
			key := ""
			ordered := rng.IntN(len(group) + 1)
			for i := range group {
				group[i] = &Item{ID: fmt.Sprintf("i%d", i), Title: fmt.Sprintf("t%d", rng.IntN(20)), Status: "todo", Priority: priorities[rng.IntN(len(priorities))]}
				if i < ordered {
					// Distinct valid keys, some far apart and some with no digit between them.
					switch next := OrderBetween(key, ""); rng.IntN(3) {
					case 0:
						key = next
					case 1:
						key = key + "1"
					default:
						key = OrderBetween(next, "")
					}
					group[i].Order = key
				}
			}
			placeSorter().Sort(group, SortDefault, false)
			for from, it := range group {
				rest := slices.Delete(slices.Clone(group), from, from+1)
				for _, pos := range placements {
					anchors := []*Item{nil}
					if pos == PlaceBefore || pos == PlaceAfter {
						anchors = rest
					}
					for _, a := range anchors {
						var anchor string
						var to int
						switch pos {
						case PlaceFirst:
							to = 0
						case PlaceLast:
							to = len(rest)
						case PlaceUp:
							to = max(from-1, 0)
						case PlaceDown:
							to = min(from+1, len(rest))
						default:
							anchor = a.ID
							to = slices.Index(rest, a)
							if pos == PlaceAfter {
								to++
							}
						}
						changes, err := Place(group, it.ID, pos, anchor)
						where := fmt.Sprintf("round %d, %s: %s %s %s", round, idsOf(group), pos, it.ID, anchor)
						if err != nil {
							t.Fatalf("%s: %v", where, err)
						}
						if want := idsOf(slices.Insert(slices.Clone(rest), to, it)); idsOf(applyPlacement(group, changes)) != want {
							t.Fatalf("%s = %q, want %q (changes %v)", where, idsOf(applyPlacement(group, changes)), want, changes)
						}
						for _, c := range changes {
							if !IsValidOrderKey(c.Order) {
								t.Fatalf("%s: invalid key %q", where, c.Order)
							}
						}
					}
				}
			}
		}
	}
}
