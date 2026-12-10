package itemcore

import (
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/config"
	"github.com/rierek/lif/pkg/item"
)

// extraPrefixCore is a Core with prefix "lif-", extra prefix "kit-" and the
// given items in memory.
func extraPrefixCore(t *testing.T, ids ...string) *Core {
	t.Helper()
	dir := t.TempDir()
	c := New(dir, &config.Config{Items: config.ItemsConfig{Path: dir, Prefix: "lif-", ExtraPrefixes: []string{"kit-"}}})
	for _, id := range ids {
		c.items[id] = &item.Item{ID: id, Title: id}
	}
	return c
}

func TestResolveShortIDAcrossPrefixes(t *testing.T) {
	t.Run("short ID finds an extra-prefix item", func(t *testing.T) {
		c := extraPrefixCore(t, "kit-abcd")
		got, err := c.Get("abcd")
		if err != nil || got.ID != "kit-abcd" {
			t.Fatalf("Get(abcd) = %v, %v; want kit-abcd", got, err)
		}
	})

	t.Run("unknown short ID is not found", func(t *testing.T) {
		c := extraPrefixCore(t, "kit-abcd")
		if _, err := c.Get("zzzz"); !errors.Is(err, ErrNotFound) {
			t.Fatalf("Get(zzzz) error = %v, want ErrNotFound", err)
		}
	})

	t.Run("short ID under two prefixes is ambiguous", func(t *testing.T) {
		c := extraPrefixCore(t, "lif-abcd", "kit-abcd")
		_, err := c.Get("abcd")
		var amb *AmbiguousIDError
		if !errors.As(err, &amb) || !slices.Equal(amb.Matches, []string{"kit-abcd", "lif-abcd"}) {
			t.Fatalf("Get(abcd) error = %v, want AmbiguousIDError naming kit-abcd and lif-abcd", err)
		}
		if id, ok := c.NormalizeID("abcd"); ok || id != "abcd" {
			t.Errorf("NormalizeID(abcd) = %q, %v; want abcd, false", id, ok)
		}
		if got, err := c.Get("kit-abcd"); err != nil || got.ID != "kit-abcd" {
			t.Errorf("Get(kit-abcd) = %v, %v; the full ID must still resolve", got, err)
		}
	})
}

func TestSuffixTakenUnderOtherPrefix(t *testing.T) {
	c := extraPrefixCore(t, "lif-abcd")
	if !c.suffixTakenLocked("kit-", "abcd") {
		t.Error("suffixTakenLocked(kit-, abcd) = false; a new kit-abcd would make abcd ambiguous")
	}
	if c.suffixTakenLocked("kit-", "wxyz") {
		t.Error("suffixTakenLocked(kit-, wxyz) = true for a free suffix")
	}
}

func TestValidatePrefixConsistencyExtraPrefixes(t *testing.T) {
	c := extraPrefixCore(t, "lif-a1b2", "kit-c3d4")
	if msg := c.ValidatePrefixConsistency(); msg != "" {
		t.Fatalf("ValidatePrefixConsistency() = %q, want empty", msg)
	}
	c.items["ops-e5f6"] = &item.Item{ID: "ops-e5f6"}
	msg := c.ValidatePrefixConsistency()
	if !strings.Contains(msg, "mixed-prefix") || !strings.Contains(msg, "extra_prefixes") {
		t.Fatalf("ValidatePrefixConsistency() = %q, want a mixed-prefix message naming extra_prefixes", msg)
	}
}

func TestRebrandSkipsExtraPrefixItems(t *testing.T) {
	c := newTestCore(t, "lif-", map[string]string{
		"lif-a1b2--a.md": "---\n# lif-a1b2\ntitle: A\nstatus: todo\ntype: task\n---\n",
		"kit-c3d4--b.md": "---\n# kit-c3d4\ntitle: B\nstatus: todo\ntype: task\n---\n",
	})
	c.config.Items.ExtraPrefixes = []string{"kit-"}

	plan := c.PlanRebrandWithRefusals("new-")
	if len(plan.Refusals) > 0 {
		t.Fatalf("Refusals = %q, want none", plan.Refusals)
	}
	if len(plan.Changes) != 1 || plan.Changes[0].OldID != "lif-a1b2" || plan.Changes[0].NewID != "new-a1b2" {
		t.Fatalf("Changes = %+v, want only lif-a1b2 -> new-a1b2", plan.Changes)
	}

	plan = c.PlanRebrandWithRefusals("kit-")
	if len(plan.Refusals) == 0 || !strings.Contains(plan.Refusals[0], "listed in extra_prefixes") {
		t.Fatalf("Refusals = %q, want a refusal naming extra_prefixes", plan.Refusals)
	}
}
