package tui

// domain_values_test.go — DAT-20: status and priority semantics come from the
// repo config, not from copies of lif's built-in names.

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/charmbracelet/lipgloss"
	"github.com/muesli/termenv"
	"github.com/rierek/lif/internal/tui/data"
	"github.com/rierek/lif/internal/tui/theme"
	"github.com/rierek/lif/pkg/item"
)

// useDomainConfig applies a config whose default priority is "high" and that
// adds the archive status "shipped".
func useDomainConfig(t *testing.T) {
	t.Helper()
	dir := t.TempDir()
	cfg := "lif:\n  default_priority: high\nstatuses:\n  - name: shipped\n    archive: true\n"
	if err := os.WriteFile(filepath.Join(dir, ".lif.yml"), []byte(cfg), 0o644); err != nil {
		t.Fatal(err)
	}
	applyDirConfig(t, dir)
	t.Cleanup(func() { applyRepoConfig(nil) })
}

func TestUnsetPriorityCountsAsTheConfiguredDefault(t *testing.T) {
	useDomainConfig(t)
	if got := data.EffectivePriority(""); got != "high" {
		t.Fatalf("EffectivePriority(\"\") = %q, want the configured default high", got)
	}
	if got := contextPriority(""); got != "high" {
		t.Errorf("contextPriority(\"\") = %q, want high", got)
	}
	unset := &item.Item{ID: "u", Title: "Unset", Status: "todo", Type: "task"}
	if !valueMenuIsCurrent(unset, valueMenuItem{group: "priority", value: "high"}) ||
		valueMenuIsCurrent(unset, valueMenuItem{group: "priority", value: "normal"}) {
		t.Error("the priority menu marks the built-in normal as current for an unset priority")
	}
	// Sorting: an unset priority ranks with the default, ahead of normal.
	normal := &item.Item{ID: "n", Title: "Aaa", Status: "todo", Type: "task", Priority: "normal"}
	beans := []*item.Item{normal, unset}
	idx := data.NewIndex(beans)
	if got := idx.Children[""]; len(got) == 2 && got[0].ID != "u" {
		t.Errorf("unset priority sorts after normal: %s first", got[0].ID)
	}
	if data.Comparator(item.SortPriority)(unset, &item.Item{Priority: "high"}) != 0 {
		t.Error("an unset priority ranks differently from the default")
	}
	m := focusBean(fixtureModel(t, []*item.Item{unset}), "u")
	if out := stripHint(m.View()); strings.Contains(out, "normal") {
		t.Errorf("detail shows the built-in priority name:\n%s", out)
	}
}

func TestWavesTreatConfiguredArchiveStatusAsDone(t *testing.T) {
	useDomainConfig(t)
	lipgloss.SetColorProfile(termenv.TrueColor)
	t.Cleanup(func() { lipgloss.SetColorProfile(termenv.Ascii) })
	items := wavesFixture()
	for _, it := range items {
		if it.ID == "k-d" {
			it.Status = "shipped"
		}
	}
	m := fixtureModel(t, items)
	m.width, m.height = 120, 40
	m = openWavesOn(t, m, "ms-w")
	muted := lipgloss.NewStyle().Foreground(theme.Surface).Render("x")
	muted = muted[:strings.Index(muted, "x")]
	rows := strings.Join(m.wavesRows(110, 30), "\n")
	if !strings.Contains(rows, muted+"╭") {
		t.Error("a card with the configured archive status is not drawn as done")
	}
}

func TestWavesHideOnlyTheScrapStatus(t *testing.T) {
	useDomainConfig(t)
	items := wavesFixture()
	for _, it := range items {
		if it.ID == "k-d" {
			it.Status = "shipped"
		}
	}
	m := openWavesOn(t, fixtureModel(t, items), "ms-w")
	if _, _, ok := m.waves.board.Pos("k-d"); !ok {
		t.Error("a shipped (archive) item vanished from the board; only scrapped items are hidden")
	}
}

// criticalMarks renders a Waves root with two parallel chains of three cards,
// the middle card of the second chain having status mid, and counts the
// critical-path colour in the output.
func criticalMarks(t *testing.T, mid string) int {
	t.Helper()
	task := func(id, status string, blockedBy ...string) *item.Item {
		return &item.Item{ID: id, Title: "Card " + id, Status: status, Type: "task", Priority: "normal", Parent: "ms", BlockedBy: blockedBy}
	}
	items := []*item.Item{
		{ID: "ms", Title: "Milestone", Status: "todo", Type: "epic", Priority: "normal"},
		task("p1", "todo"), task("p2", "todo", "p1"), task("p3", "todo", "p2"),
		task("q1", "todo"), task("q2", mid, "q1"), task("q3", "todo", "q2"),
	}
	m := fixtureModel(t, items)
	m.width, m.height = 120, 40
	m = openWavesOn(t, m, "ms")
	red := lipgloss.NewStyle().Foreground(theme.Red).Render("x")
	red = red[:strings.Index(red, "x")]
	return strings.Count(strings.Join(m.wavesRows(110, 30), "\n"), red)
}

// TestCriticalPathSkipsConfiguredArchiveStatus: a card of a configured
// archive status carries no remaining effort, so a chain through it is
// shorter and drops out of the critical path, exactly as with "completed".
func TestCriticalPathSkipsConfiguredArchiveStatus(t *testing.T) {
	lipgloss.SetColorProfile(termenv.TrueColor)
	t.Cleanup(func() { lipgloss.SetColorProfile(termenv.Ascii) })
	want := criticalMarks(t, "completed")
	if want == 0 {
		t.Fatal("the baseline draws no critical path")
	}
	useDomainConfig(t)
	if got := criticalMarks(t, "shipped"); got != want {
		t.Errorf("critical-path marks with a shipped middle card = %d, want %d (as with completed)", got, want)
	}
}
