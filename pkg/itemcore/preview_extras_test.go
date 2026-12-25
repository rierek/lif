package itemcore

import (
	"testing"

	"github.com/rierek/lif/pkg/item"
)

// PreviewExtras returns the state Update would write for the extra ops and
// leaves the argument alone.
func TestPreviewExtrasAppliesExtraOpsToAClone(t *testing.T) {
	b := &item.Item{ID: "test-pe01", Status: "todo", Extra: map[string]any{"keep": 1, "drop": 2}}

	got := PreviewExtras(b, WithExtraOps(map[string]any{"set": "v"}, []string{"drop"}))

	if got == b {
		t.Fatal("PreviewExtras returned its argument, want a clone")
	}
	if got.Extra["set"] != "v" || got.Extra["keep"] != 1 {
		t.Errorf("preview Extra = %v, want set and keep", got.Extra)
	}
	if _, has := got.Extra["drop"]; has {
		t.Errorf("preview Extra = %v, want drop removed", got.Extra)
	}
	if _, has := b.Extra["set"]; has || b.Extra["drop"] != 2 {
		t.Errorf("argument Extra = %v, want it untouched", b.Extra)
	}
}

func TestPreviewExtrasWithoutOpsIsAClone(t *testing.T) {
	b := &item.Item{ID: "test-pe02", Status: "todo", Tags: []string{"a"}}

	got := PreviewExtras(b)

	if got == b || got.ID != b.ID || got.Status != b.Status {
		t.Fatalf("PreviewExtras = %+v, want a clone of %+v", got, b)
	}
	got.Tags[0] = "changed"
	if b.Tags[0] != "a" {
		t.Error("the clone shares its tags with the argument")
	}
}
