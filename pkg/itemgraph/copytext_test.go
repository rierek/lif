package itemgraph

import (
	"context"
	"errors"
	"runtime"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/item"
	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func TestCopyText(t *testing.T) {
	r := newTestResolver(t)
	for _, it := range []*item.Item{
		{ID: "beans-p", Title: "Parent", Status: "todo", Type: "feature"},
		{ID: "beans-open", Title: "Open child", Status: "todo", Type: "task", Parent: "beans-p"},
		{ID: "beans-done", Title: "Done child", Status: "completed", Type: "task", Parent: "beans-p"},
		{ID: "beans-big", Title: "Big", Status: "todo", Type: "task", Body: strings.Repeat("x", MaxCopyBytes)},
	} {
		if err := r.Core.Create(it); err != nil {
			t.Fatal(err)
		}
	}
	ctx := context.Background()
	text := func(format model.CopyFormat, ids ...string) string {
		t.Helper()
		got, err := r.CopyText(ctx, ids, format)
		if err != nil {
			t.Fatalf("%s %v: %v", format, ids, err)
		}
		return got
	}

	// Several lines keep the order of the ids, not a sort.
	if got, want := text(model.CopyFormatLine, "beans-open", "beans-p"), "beans-open - Open child\nbeans-p - Parent\n"; got != want {
		t.Errorf("LINE = %q, want %q", got, want)
	}
	// The yl view leaves done children out; the file of the item lists them all.
	if got, want := text(model.CopyFormatList, "beans-p"), "beans-p - Parent\n  +-- beans-open - Open child\n"; got != want {
		t.Errorf("LIST = %q, want %q", got, want)
	}
	if got := text(model.CopyFormatListFull, "beans-p"); !strings.Contains(got, "\n## beans-open - Open child\n") || strings.Contains(got, "beans-done") {
		t.Errorf("LIST_FULL = %q", got)
	}
	if got := text(model.CopyFormatFull, "beans-p"); !strings.Contains(got, "| beans-done | task | completed |") {
		t.Errorf("FULL = %q", got)
	}

	var invalid *itemcore.ValidationError
	for name, call := range map[string]struct {
		format model.CopyFormat
		ids    []string
	}{
		"no item":              {model.CopyFormatLine, nil},
		"too many items":       {model.CopyFormatLine, make([]string, MaxBatchChanges+1)},
		"two items for a file": {model.CopyFormatFull, []string{"beans-p", "beans-open"}},
		"too large":            {model.CopyFormatFull, []string{"beans-big"}},
	} {
		if got, err := r.CopyText(ctx, call.ids, call.format); got != "" || !errors.As(err, &invalid) {
			t.Errorf("%s: got %d bytes, err %v; want a ValidationError", name, len(got), err)
		}
	}
	// Children that are too large only together are refused before their text is built.
	for _, id := range []string{"beans-c1", "beans-c2", "beans-c3", "beans-c4"} {
		if err := r.Core.Create(&item.Item{ID: id, Title: id, Status: "todo", Type: "task", Parent: "beans-open", Body: strings.Repeat("x", MaxCopyBytes/2)}); err != nil {
			t.Fatal(err)
		}
	}
	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	_, err := r.CopyText(ctx, []string{"beans-open"}, model.CopyFormatListFull)
	runtime.ReadMemStats(&after)
	if !errors.As(err, &invalid) {
		t.Errorf("LIST_FULL over the limit: err %v; want a ValidationError", err)
	}
	if got := after.TotalAlloc - before.TotalAlloc; got > MaxCopyBytes/4 {
		t.Errorf("LIST_FULL over the limit allocated %d bytes; it must be refused before rendering", got)
	}

	// One gone item fails the whole call: no partial text.
	if got, err := r.CopyText(ctx, []string{"beans-p", "beans-gone"}, model.CopyFormatLine); got != "" || !errors.Is(err, itemcore.ErrNotFound) {
		t.Errorf("gone item: %q, %v", got, err)
	}
}
