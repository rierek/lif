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
	keyed := placeGroup("a=A", "b=B", "c=C")
	unkeyed := placeGroup("a", "b", "c")
	shared := placeGroup("a=V", "b=V")
	for _, tc := range []struct {
		group      []*Item
		id, anchor string
		pos        Placement
	}{
		{keyed, "a", "", PlaceFirst},
		{keyed, "c", "", PlaceLast},
		{keyed, "b", "c", PlaceBefore},
		{keyed, "b", "a", PlaceAfter},
		{unkeyed, "a", "", PlaceUp},
		{unkeyed, "c", "", PlaceDown},
		{shared, "a", "", PlaceUp},
		{shared, "b", "", PlaceDown},
	} {
		changes, err := Place(tc.group, tc.id, tc.pos, tc.anchor)
		if err != nil || len(changes) != 0 {
			t.Errorf("%s %s %s %s: changes = %v, err = %v, want none", idsOf(tc.group), tc.pos, tc.id, tc.anchor, changes, err)
		}
	}
}

// The person wants the item to stay there: an item without a key gets one.
func TestPlaceKeysAnItemThatStandsAtTheTargetWithoutOne(t *testing.T) {
	for _, tc := range []struct {
		group         []*Item
		id, anchor    string
		pos           Placement
		changed, want string
	}{
		{placeGroup("a", "b", "c"), "a", "", PlaceFirst, "a", "a b c"},
		{placeGroup("a=A", "b", "c"), "b", "a", PlaceAfter, "b", "a b c"},
		{placeGroup("a=A", "b", "c"), "b", "c", PlaceBefore, "b", "a b c"},
		{placeGroup("a", "b", "c"), "c", "", PlaceLast, "a b c", "a b c"},
	} {
		changes, err := Place(tc.group, tc.id, tc.pos, tc.anchor)
		if err != nil || changedIDs(changes) != tc.changed || idsOf(applyPlacement(tc.group, changes)) != tc.want {
			t.Errorf("%s %s %s: changes = %v, err = %v, want keys for %s", tc.pos, tc.id, tc.anchor, changes, err, tc.changed)
		}
	}
}

// Equal keys are normal (each status group starts with the same ones): where no
// key fits, as few following siblings as possible get a new one, the last first.
func TestPlaceRekeysTheFollowingSiblingsThatLeaveNoRoom(t *testing.T) {
	for _, tc := range []struct {
		group         []*Item
		id, anchor    string
		pos           Placement
		changed, want string
	}{
		{placeGroup("b=V", "y=V"), "y", "b", PlaceAfter, "y", "b y"},
		{placeGroup("b=V", "y=V"), "b", "", PlaceFirst, "b", "b y"},
		{placeGroup("b=V", "c", "y=V"), "c", "b", PlaceAfter, "y c", "b c y"},
		{placeGroup("a=A", "b=V", "c=V", "d=x"), "a", "b", PlaceAfter, "c a", "b a c d"},
		{placeGroup("a=V", "b=V", "c=V", "d=x"), "d", "b", PlaceBefore, "c b d", "a d b c"},
		{placeGroup("a=0", "b=1"), "b", "a", PlaceBefore, "a b", "b a"},
		{placeGroup("a=~", "b=~", "c"), "c", "a", PlaceAfter, "a b c", "a c b"},
	} {
		changes, err := Place(tc.group, tc.id, tc.pos, tc.anchor)
		if err != nil {
			t.Errorf("%s %s %s %s: %v", idsOf(tc.group), tc.pos, tc.id, tc.anchor, err)
			continue
		}
		got := applyPlacement(tc.group, changes)
		if changedIDs(changes) != tc.changed || idsOf(got) != tc.want {
			t.Errorf("%s %s %s %s: changed %q to %q, want %q to %q", idsOf(tc.group), tc.pos, tc.id, tc.anchor, changedIDs(changes), idsOf(got), tc.changed, tc.want)
		}
	}
}

func TestPlaceRefusalsNameTheItems(t *testing.T) {
	group := placeGroup("a=A", "b=V")
	for _, tc := range []struct {
		id, anchor string
		pos        Placement
		names      []string
	}{
		{"a", "zz", PlaceBefore, []string{"a", "zz"}},
		{"a", "", PlaceAfter, []string{"a"}},
		{"a", "a", PlaceAfter, []string{"a"}},
		{"zz", "", PlaceFirst, []string{"zz"}},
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

// generatedGroup is a sorted group of n items, some without a key. Keys are
// shared, lie with no digit between them or far apart; with handWritten they
// are also keys that lif never generates.
func generatedGroup(rng *rand.Rand, n int, handWritten bool) []*Item {
	priorities := []string{"", "critical", "high", "low"}
	group := make([]*Item, n)
	key := "V"
	keyed := rng.IntN(n + 1)
	for i := range group {
		group[i] = &Item{ID: fmt.Sprintf("i%d", i), Title: fmt.Sprintf("t%d", rng.IntN(20)), Status: "todo", Priority: priorities[rng.IntN(len(priorities))]}
		if i >= keyed {
			continue
		}
		switch next := OrderBetween(key, ""); rng.IntN(5) {
		case 0:
			key = next
		case 1:
			key += "1"
		case 2:
			key = OrderBetween(next, "")
		}
		group[i].Order = key
		if handWritten && rng.IntN(3) == 0 {
			group[i].Order = []string{"0", "00", "A0", "V0", "~", "é", "a-b"}[rng.IntN(7)]
		}
	}
	placeSorter().Sort(group, SortDefault, false)
	return group
}

// Every position on generated groups of 0 to 8 siblings: the item lands at the
// target index by its key, all other siblings keep their relative order, also
// after each single write, and no more siblings are written than needed.
func TestPlacePropertyOnGeneratedGroups(t *testing.T) {
	rng := rand.New(rand.NewPCG(1, 2))
	for siblings := 0; siblings <= 8; siblings++ {
		for round := range 300 {
			handWritten := round%3 == 0
			group := generatedGroup(rng, siblings+1, handWritten)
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
						where := fmt.Sprintf("round %d, %v: %s %s %s", round, keysOf(group), pos, it.ID, anchor)
						if err != nil {
							t.Fatalf("%s: %v", where, err)
						}
						placed := slices.Insert(slices.Clone(rest), to, it)
						got := applyPlacement(group, changes)
						if idsOf(got) != idsOf(placed) {
							t.Fatalf("%s = %q, want %q (changes %v)", where, idsOf(got), idsOf(placed), changes)
						}
						for i, c := range changes {
							if !IsValidOrderKey(c.Order) {
								t.Fatalf("%s: invalid key %q", where, c.Order)
							}
							// A write that fails after this one leaves the others in order.
							if !handWritten && without(applyPlacement(group, changes[:i+1]), it.ID) != idsOf(rest) {
								t.Fatalf("%s: writes 1 to %d reorder the siblings (changes %v)", where, i+1, changes)
							}
						}
						boundary := to == from && (pos == PlaceUp || pos == PlaceDown)
						byKey := got[to].Order != "" &&
							(to == 0 || got[to-1].Order < got[to].Order) &&
							(to == len(got)-1 || got[to+1].Order == "" || got[to].Order < got[to+1].Order)
						if !boundary && !byKey {
							t.Fatalf("%s: %v holds by the tie-break only", where, keysOf(got))
						}
						stands := boundary || to == from && it.Order != "" &&
							(to == 0 || group[to-1].Order < it.Order) &&
							(to == len(group)-1 || group[to+1].Order == "" || it.Order < group[to+1].Order)
						if stands != (len(changes) == 0) {
							t.Fatalf("%s: changes = %v, stands = %v", where, changes, stands)
						}
						if handWritten || len(changes) == 0 {
							continue
						}
						// Only the followers whose key is not above the one before the item are in the way.
						inTheWay, rekeyed := 0, 0
						for _, f := range rest[to:] {
							if to > 0 && f.Order != "" && f.Order <= rest[to-1].Order {
								inTheWay++
							}
							if slices.ContainsFunc(changes, func(c OrderChange) bool { return c.ID == f.ID }) {
								rekeyed++
							}
						}
						if rekeyed != inTheWay {
							t.Fatalf("%s: %d followers rekeyed, %d in the way (changes %v)", where, rekeyed, inTheWay, changes)
						}
					}
				}
			}
		}
	}
}

func keysOf(items []*Item) []string {
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.ID + "=" + it.Order
	}
	return out
}

func without(items []*Item, id string) string {
	return idsOf(slices.DeleteFunc(slices.Clone(items), func(it *Item) bool { return it.ID == id }))
}
