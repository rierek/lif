package graph

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/rierek/lif/pkg/itemcore"
	"github.com/rierek/lif/pkg/itemgraph"
	"github.com/rierek/lif/pkg/itemgraph/model"
)

func extra(kv ...string) []*model.ExtraKeyInput {
	var out []*model.ExtraKeyInput
	for i := 0; i < len(kv); i += 2 {
		out = append(out, &model.ExtraKeyInput{Key: kv[i], Value: kv[i+1]})
	}
	return out
}

func TestUpdateItemExtraKeys(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	mr := resolver.Mutation()
	before := createTestItem(t, core, "x-1", "One", "todo").ETag()

	title := "Renamed"
	got, err := mr.UpdateItem(ctx, "x-1", model.UpdateItemInput{Title: &title, SetExtra: extra("owner", "erik", "n", "7"), IfMatch: &before})
	if err != nil {
		t.Fatal(err)
	}
	// One write: the returned etag is the etag of the file, which holds both.
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}
	stored, err := core.Get("x-1")
	if err != nil {
		t.Fatal(err)
	}
	if stored.Title != title || stored.Extra["owner"] != "erik" || stored.Extra["n"] != "7" {
		t.Fatalf("stored title %q extra %v", stored.Title, stored.Extra)
	}
	if got.ETag() != stored.ETag() || got.ETag() == before {
		t.Errorf("etag = %s, stored %s, before %s", got.ETag(), stored.ETag(), before)
	}

	// Remove one key; a key the item lacks is no error.
	got, err = mr.UpdateItem(ctx, "x-1", model.UpdateItemInput{UnsetExtra: []string{"n", "absent"}})
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := got.Extra["n"]; ok || got.Extra["owner"] != "erik" {
		t.Errorf("extra after unset = %v", got.Extra)
	}

	// The largest value is accepted.
	if _, err := mr.UpdateItem(ctx, "x-1", model.UpdateItemInput{SetExtra: extra("big", strings.Repeat("a", itemgraph.MaxExtraValueBytes))}); err != nil {
		t.Errorf("value at the limit: %v", err)
	}
}

func TestUpdateItemExtraValuesSurviveReload(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	createTestItem(t, core, "x-1", "One", "todo")
	createTestItem(t, core, "x-2", "Two", "todo")
	values := []string{"intro\n---\nmore", "\ta\nb", "\n\n", "a\n---\nstatus: done"}
	var kv []string
	for i, v := range values {
		kv = append(kv, fmt.Sprintf("k%d", i), v)
	}

	if _, err := resolver.Mutation().UpdateItem(ctx, "x-1", model.UpdateItemInput{SetExtra: extra(kv...)}); err != nil {
		t.Fatal(err)
	}
	if _, err := resolver.Mutation().UpdateItems(ctx, []*model.ItemChangeInput{
		{ID: "x-2", Input: &model.UpdateItemInput{SetExtra: extra(kv...)}},
	}); err != nil {
		t.Fatal(err)
	}
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"x-1", "x-2"} {
		b, err := core.Get(id)
		if err != nil {
			t.Fatal(err)
		}
		for i, v := range values {
			if got := b.Extra[fmt.Sprintf("k%d", i)]; got != v {
				t.Errorf("%s k%d = %q, want %q", id, i, got, v)
			}
		}
		if b.Status != "todo" || b.Body != "" {
			t.Errorf("%s status %q body %q", id, b.Status, b.Body)
		}
	}
}

// A key a hand-written file holds can be removed, though it cannot be set.
func TestUpdateItemUnsetsAnyKey(t *testing.T) {
	resolver, core := setupTestResolver(t)
	long := strings.Repeat("k", 300)
	b := createTestItem(t, core, "x-1", "One", "todo")
	b.Extra = map[string]any{long: "v", "a\tb": "v"}
	if err := core.Update(b, nil); err != nil {
		t.Fatal(err)
	}

	got, err := resolver.Mutation().UpdateItem(context.Background(), "x-1", model.UpdateItemInput{UnsetExtra: []string{long, "a\tb"}})
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Extra) != 0 {
		t.Errorf("extra = %q", got.Extra)
	}
}

// The batch check judges the status policy with the extra keys of each change.
func TestUpdateItemsStatusPolicySeesSetExtra(t *testing.T) {
	resolver, core := setupTestResolver(t)
	core.Config().Items.RequireFieldsOn = map[string][]string{"completed": {"proof"}}
	createTestItem(t, core, "x-1", "One", "todo")
	status := "completed"

	_, err := resolver.Mutation().UpdateItems(context.Background(), []*model.ItemChangeInput{
		{ID: "x-1", Input: &model.UpdateItemInput{Status: &status, SetExtra: extra("proof", "run")}},
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestUpdateItemExtraKeysRefused(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	mr := resolver.Mutation()
	before := createTestItem(t, core, "x-1", "One", "todo").ETag()

	cases := []struct {
		name, wantIn string
		input        model.UpdateItemInput
	}{
		{"empty set key", "\"\"", model.UpdateItemInput{SetExtra: extra("ok", "1", "", "2")}},
		{"reserved set key", "\"status\"", model.UpdateItemInput{SetExtra: extra("status", "done")}},
		{"empty unset key", "\"\"", model.UpdateItemInput{UnsetExtra: []string{""}}},
		{"reserved unset key", "\"order\"", model.UpdateItemInput{UnsetExtra: []string{"order"}}},
		{"merge key", "\"<<\"", model.UpdateItemInput{SetExtra: extra("<<", "x")}},
		{"line break in key", "a\\nb", model.UpdateItemInput{SetExtra: extra("a\nb", "x")}},
		{"byte order mark in key", "ufeff", model.UpdateItemInput{SetExtra: extra("\ufeffa", "x")}},
		{"key too long", "exceeds", model.UpdateItemInput{SetExtra: extra(strings.Repeat("k", 257), "x")}},
		{"key set twice", "\"a\"", model.UpdateItemInput{SetExtra: extra("a", "1", "a", "2")}},
		{"key in both", "\"a\"", model.UpdateItemInput{SetExtra: extra("a", "1"), UnsetExtra: []string{"a"}}},
		{"value too long", "\"big\"", model.UpdateItemInput{SetExtra: extra("big", strings.Repeat("a", itemgraph.MaxExtraValueBytes+1))}},
	}
	for _, c := range cases {
		title := "Changed"
		c.input.Title = &title
		_, err := mr.UpdateItem(ctx, "x-1", c.input)
		var invalid *itemcore.ValidationError
		if !errors.As(err, &invalid) || !strings.Contains(err.Error(), c.wantIn) {
			t.Errorf("%s: err = %v, want a validation error naming %s", c.name, err, c.wantIn)
		}
	}

	stale := "0123456789abcdef"
	_, err := mr.UpdateItem(ctx, "x-1", model.UpdateItemInput{SetExtra: extra("a", "1"), IfMatch: &stale})
	var conflict *itemcore.ETagMismatchError
	if !errors.As(err, &conflict) {
		t.Errorf("stale ifMatch: err = %v, want a conflict", err)
	}

	b, err := core.Get("x-1")
	if err != nil {
		t.Fatal(err)
	}
	if b.ETag() != before {
		t.Errorf("a refused write changed the item: %v %q", b.Extra, b.Title)
	}
}

func TestUpdateItemsExtraKeys(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	mr := resolver.Mutation()
	createTestItem(t, core, "x-1", "One", "todo")
	createTestItem(t, core, "x-2", "Two", "todo")

	// A refused key in the second change writes neither.
	_, err := mr.UpdateItems(ctx, []*model.ItemChangeInput{
		{ID: "x-1", Input: &model.UpdateItemInput{SetExtra: extra("a", "1")}},
		{ID: "x-2", Input: &model.UpdateItemInput{SetExtra: extra("title", "no")}},
	})
	var batch *itemgraph.BatchError
	if !errors.As(err, &batch) || !batch.Refused {
		t.Fatalf("err = %v, want a refused batch", err)
	}
	if b, _ := core.Get("x-1"); len(b.Extra) != 0 {
		t.Errorf("x-1 written: %v", b.Extra)
	}

	// Each change writes its own keys.
	got, err := mr.UpdateItems(ctx, []*model.ItemChangeInput{
		{ID: "x-1", Input: &model.UpdateItemInput{SetExtra: extra("a", "1")}},
		{ID: "x-2", Input: &model.UpdateItemInput{SetExtra: extra("b", "2")}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(got[0].Extra, got[1].Extra) != "map[a:1] map[b:2]" {
		t.Errorf("extra = %v %v", got[0].Extra, got[1].Extra)
	}
}

func TestQueryExtraKeys(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	for id, keys := range map[string][]string{"x-1": {"b", "c"}, "x-2": {"b", "a"}, "x-3": {"b", "c"}, "x-4": {"a"}} {
		b := createTestItem(t, core, id, id, "completed")
		b.Extra = map[string]any{}
		for _, k := range keys {
			b.Extra[k] = "v"
		}
		if err := core.Update(b, nil); err != nil {
			t.Fatal(err)
		}
	}
	if err := core.Archive("x-3", nil); err != nil {
		t.Fatal(err)
	}

	got, err := resolver.Query().ExtraKeys(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var lines []string
	for _, u := range got {
		lines = append(lines, fmt.Sprintf("%s=%d", u.Name, u.Count))
	}
	if want := []string{"b=3", "a=2", "c=2"}; !slices.Equal(lines, want) {
		t.Errorf("extraKeys = %v, want %v", lines, want)
	}
}

func TestHubGateExtraKeysIsAnItemField(t *testing.T) {
	if c, ok := rootFieldClasses["Query.extraKeys"]; !ok || c != itemField {
		t.Errorf("Query.extraKeys = %v (classified %v), want itemField", c, ok)
	}
}

func TestCreateItemExtraKeys(t *testing.T) {
	resolver, core := setupTestResolver(t)
	ctx := context.Background()
	mr := resolver.Mutation()

	got, err := mr.CreateItem(ctx, model.CreateItemInput{Title: "With keys", SetExtra: extra("owner", "erik", "n", "7")})
	if err != nil {
		t.Fatal(err)
	}
	// One write: the returned etag is the etag of the file, which holds both.
	if err := core.Load(); err != nil {
		t.Fatal(err)
	}
	stored, err := core.Get(got.ID)
	if err != nil {
		t.Fatal(err)
	}
	if stored.Extra["owner"] != "erik" || stored.Extra["n"] != "7" || stored.ETag() != got.ETag() {
		t.Fatalf("stored extra %v, etag %s (returned %s)", stored.Extra, stored.ETag(), got.ETag())
	}

	// A reserved name refuses the whole create: no file is written.
	before := len(core.All())
	if _, err := mr.CreateItem(ctx, model.CreateItemInput{Title: "Refused", SetExtra: extra("status", "x")}); err == nil || !strings.Contains(err.Error(), "reserved") {
		t.Fatalf("err = %v, want the reserved key refused", err)
	}
	if n := len(core.All()); n != before {
		t.Errorf("items = %d, want %d", n, before)
	}
}
