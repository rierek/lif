package copytext

import (
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

// The exact texts of every format are pinned by the golden files of
// internal/tui (TestYankGolden).
func TestTableCountsAnUnsetPriorityAsTheConfiguredDefault(t *testing.T) {
	cfg := config.Default()
	cfg.Items.DefaultPriority = "high"
	child := &item.Item{ID: "c", Title: "Child", Status: "todo", Type: "task"}
	got, err := Text(cfg, Full, &item.Item{ID: "p", Title: "Parent"}, []*item.Item{child})
	if err != nil {
		t.Fatal(err)
	}
	if want := "| c | task | todo | high | Child |\n"; !strings.HasSuffix(got, want) {
		t.Errorf("table row = %q, want suffix %q", got, want)
	}
}
