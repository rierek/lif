package waves

import (
	"strconv"
	"testing"
	"time"

	"github.com/rierek/lif/pkg/item"
)

// large is one root with n children and edges links, every link from an
// earlier to a later child: chains, fans and redundant edges, no randomness.
func large(n, edges int) map[string]*item.Item {
	items := map[string]*item.Item{"root": {ID: "root", Status: "todo"}}
	ids := make([]string, n)
	for i := range ids {
		ids[i] = "c" + strconv.Itoa(1000+i)
		items[ids[i]] = &item.Item{ID: ids[i], Parent: "root", Status: "todo"}
	}
	for step, left := 1, edges; left > 0; step += 6 {
		for i := step; i < n && left > 0; i++ {
			items[ids[i]].BlockedBy = append(items[ids[i]].BlockedBy, ids[i-step])
			left--
		}
	}
	return items
}

func notDone(string) bool { return false }

// The budget of a large board: 50 ms. The best of five runs counts, so that a
// busy machine does not fail the test.
func TestBuildLargeBoardWithinBudget(t *testing.T) {
	items := large(300, 360)
	best := time.Hour
	var l *Layout
	for range 5 {
		start := time.Now()
		l = Build(items, "root", notDone)
		best = min(best, time.Since(start))
	}
	if len(l.Cards) != 300 || len(l.Edges) != 360 {
		t.Fatalf("board has %d cards and %d edges, want 300 and 360", len(l.Cards), len(l.Edges))
	}
	t.Logf("best of five: %v", best)
	if best > 50*time.Millisecond {
		t.Errorf("layout took %v, want at most 50ms", best)
	}
}

func BenchmarkBuild(b *testing.B) {
	items := large(300, 360)
	for b.Loop() {
		Build(items, "root", notDone)
	}
}
